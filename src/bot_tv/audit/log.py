"""Escritura de la auditoría."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import random
import re
from collections.abc import AsyncGenerator, Callable, Mapping, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

import asyncpg

from bot_tv.audit.events import Action, Actor, AuditEvent, DetailValue, Outcome
from bot_tv.audit.mirror import AuditMirror
from bot_tv.audit.seal import (
    FIRST_SEAL,
    AuditRow,
    canonical_json,
    compute_checkpoint_proof,
    compute_seal,
)
from bot_tv.audit.verify import AuditReport, verify_chain
from bot_tv.config import SealError, Vault
from bot_tv.utils.security import redact_secrets

if TYPE_CHECKING:
    from bot_tv.database.repositories.audit_repo import AuditRepository

LOGGER = logging.getLogger(__name__)

DEFAULT_RETENTION = timedelta(days=365)
_SEAL_PURPOSE = "audit-seal"
_ORIGIN_PURPOSE = "audit-origin"
_FLUSH_SECONDS = 5.0
_PURGE_SECONDS = 24 * 60 * 60.0
_MAX_QUEUED = 5000
_MAX_BATCH = 500
_MAX_TEXT = 300
# Otra copia de la app escribió primero: se vuelve a numerar y se intenta de nuevo.
_MAX_ATTEMPTS = 20
_MAX_WAIT_SECONDS = 0.05
_SECRET_NAME = re.compile(r"password|contraseñ|token|secret|key|clave|c[oó]digo", re.I)
_HIDDEN = "***"

UNAVAILABLE_MSG = (
    "No se pudo registrar la acción, así que no se hizo. Intenta de nuevo."
)


class AuditUnavailableError(Exception):
    """No se pudo escribir la auditoría: la acción no debe hacerse."""

    def __init__(self) -> None:
        super().__init__(UNAVAILABLE_MSG)


@dataclass(slots=True)
class AuditStep:
    """Una acción en curso. Sin más, termina como hecha."""

    outcome: Outcome = Outcome.DONE
    detail: dict[str, DetailValue] = field(default_factory=dict)

    def refuse(self, reason: str) -> None:
        """No se hizo: Twitch o la app la rechazaron."""
        self.outcome = Outcome.REFUSED
        self.detail["reason"] = reason

    def fail(self, reason: str) -> None:
        """No se hizo, o no se sabe: algo falló."""
        self.outcome = Outcome.FAILED
        self.detail["reason"] = reason


class AuditLog:
    """Único camino para escribir en la auditoría."""

    def __init__(
        self,
        repo: AuditRepository,
        vault: Vault,
        mirror: AuditMirror,
        retention: timedelta = DEFAULT_RETENTION,
    ) -> None:
        self.retention = retention
        self._repo = repo
        self._vault = vault
        self._mirror = mirror
        self._key = vault.derive_key(_SEAL_PURPOSE)
        self._head: tuple[int, bytes] | None = None
        self._lock = asyncio.Lock()
        # Vaciar la cola, y comprobar o borrar: cada cosa, de a una a la vez.
        self._flush_lock = asyncio.Lock()
        self._review_lock = asyncio.Lock()
        self._queue: list[tuple[datetime, AuditEvent]] = []
        self._tasks: list[asyncio.Task[None]] = []
        self._listeners: list[Callable[[Sequence[AuditRow]], None]] = []

    def on_written(self, listener: Callable[[Sequence[AuditRow]], None]) -> None:
        """Avisa de cada escritura, después de hecha."""
        self._listeners.append(listener)

    def start(self) -> None:
        """Empieza a escribir lo que se acumula y a borrar lo que vence."""
        self._tasks = [
            asyncio.create_task(self._flush_forever()),
            asyncio.create_task(self._purge_forever()),
        ]

    async def close(self) -> None:
        """Escribe lo pendiente y se detiene."""
        # Cortar una escritura a la mitad la repetiría.
        async with self._flush_lock:
            for task in self._tasks:
                task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks = []
        await self.flush()

    async def record(self, event: AuditEvent) -> int:
        """Escribe ahora y retorna el número de la fila."""
        try:
            return (await self._write([(datetime.now(UTC), event)]))[0].id
        except (asyncpg.PostgresError, asyncpg.InterfaceError, OSError) as e:
            LOGGER.error("No se pudo escribir la auditoría: %s", type(e).__name__)
            raise AuditUnavailableError from e

    def enqueue(self, event: AuditEvent) -> None:
        """Deja una fila para escribir con otras, en unos segundos.

        Es para lo frecuente que no afecta a nadie más: mensajes, visitas y consultas.
        """
        if len(self._queue) >= _MAX_QUEUED:
            LOGGER.error("La auditoría lleva mucho sin poder escribirse: falta una.")
            return
        self._queue.append((datetime.now(UTC), event))

    @asynccontextmanager
    async def action(
        self,
        actor: Actor,
        action: Action,
        *,
        target: str | None = None,
        detail: Mapping[str, DetailValue] | None = None,
    ) -> AsyncGenerator[AuditStep]:
        """Registra una acción antes de hacerla, y cómo terminó.

        Si no se puede registrar, falla con `AuditUnavailableError` sin hacerla.
        """
        event = AuditEvent(actor, action, Outcome.STARTED, target, detail or {})
        started_id = await self.record(event)
        step = AuditStep(detail=dict(event.detail))
        try:
            yield step
        except BaseException as e:
            if step.outcome is Outcome.DONE:  # si ya se rechazó, ese es el motivo
                step.outcome = Outcome.FAILED
                step.detail["reason"] = type(e).__name__
            raise
        finally:
            # La acción ya ocurrió: si la base no responde, su resultado espera en cola.
            self.enqueue(
                replace(
                    event,
                    outcome=step.outcome,
                    detail=step.detail,
                    started_id=started_id,
                )
            )

    async def flush(self) -> None:
        """Escribe lo acumulado. Si no se puede, queda para la próxima vez.

        Quien espera puede irse a la mitad; la escritura termina igual. Cortada entre
        la base y la cola, se repetiría.
        """
        await asyncio.shield(self._drain())

    async def _drain(self) -> None:
        async with self._flush_lock:
            while batch := self._queue[:_MAX_BATCH]:
                try:
                    await self._write(batch)
                except Exception as e:
                    LOGGER.error(
                        "Auditoría sin escribir por ahora: %s", type(e).__name__
                    )
                    return
                del self._queue[: len(batch)]

    async def verify(self) -> AuditReport:
        """Comprueba que nadie haya cambiado ni borrado nada."""
        await self.flush()
        async with self._review_lock:
            return await verify_chain(self._repo, self._key, self._mirror)

    async def purge(self) -> None:
        """Borra lo que ya venció, en la base y en la copia."""
        async with self._review_lock:
            async with self._lock:
                if expired := await self._repo.get_last_expired():
                    proof = compute_checkpoint_proof(self._key, *expired)
                    await self._repo.delete_expired(*expired, proof)
            await asyncio.to_thread(self._mirror.remove_older_than, self.retention)

    async def read_account(self, number: int) -> AsyncGenerator[list[AuditRow]]:
        """Todo lo de una cuenta, de lo más antiguo a lo más nuevo, por páginas."""
        await self.flush()
        last_id = 0
        while page := await self._repo.get_page_of(number, last_id, _MAX_BATCH):
            yield page
            last_id = page[-1].id

    def open_origin(self, row: AuditRow, origin_key: bytes | None) -> dict[str, str]:
        """Desde dónde se actuó. Vacío si la cuenta, y con ella su clave, ya no está."""
        if row.origin is None or (row.account_number is not None and not origin_key):
            return {}
        vault = Vault(origin_key) if origin_key else self._vault
        with contextlib.suppress(SealError):
            return json.loads(vault.unseal(_ORIGIN_PURPOSE, (str(row.id),), row.origin))
        return {}

    async def _write(
        self, events: Sequence[tuple[datetime, AuditEvent]]
    ) -> list[AuditRow]:
        """Numera, sella y guarda. Una escritura a la vez: cada una sigue a la otra."""
        async with self._lock:
            for _ in range(_MAX_ATTEMPTS):
                if self._head is None:
                    self._head = await self._repo.get_head() or (0, FIRST_SEAL)
                rows = self._seal(events, *self._head)
                try:
                    await self._repo.insert(rows)
                except asyncpg.UniqueViolationError:
                    # Un corte pudo ocultar que la escritura sí llegó.
                    if await self._repo.get_seal(rows[0].id) != rows[0].seal:
                        self._head = None
                        # Una espera al azar, para no volver a chocar con la otra.
                        await asyncio.sleep(random.uniform(0, _MAX_WAIT_SECONDS))
                        continue
                except BaseException:
                    self._head = None
                    raise
                self._head = rows[-1].id, rows[-1].seal
                await self._copy(rows)
                for listener in self._listeners:
                    listener(rows)
                return rows
        raise asyncpg.InterfaceError("Otra copia de la app no deja escribir.")

    async def _copy(self, rows: list[AuditRow]) -> None:
        try:
            await asyncio.to_thread(self._mirror.append, rows)
        except OSError as e:
            LOGGER.error("No se pudo copiar la auditoría: %s", type(e).__name__)

    def _seal(
        self,
        events: Sequence[tuple[datetime, AuditEvent]],
        last_id: int,
        previous_seal: bytes,
    ) -> list[AuditRow]:
        rows: list[AuditRow] = []
        for row_id, (at, event) in enumerate(events, start=last_id + 1):
            row = AuditRow(
                id=row_id,
                at=at,
                expires_at=at + self.retention,
                account_number=event.actor.account_number,
                category=event.action.category,
                action=event.action,
                target=_clean(event.target) if event.target else None,
                outcome=event.outcome,
                started_id=event.started_id,
                detail=canonical_json(_clean_detail(event.detail)),
                origin=self._seal_origin(row_id, event.actor),
                previous_seal=previous_seal,
            )
            previous_seal = compute_seal(self._key, row)
            rows.append(replace(row, seal=previous_seal))
        return rows

    def _seal_origin(self, row_id: int, actor: Actor) -> str | None:
        origin = {
            name: _clean(value)
            for name, value in (
                ("address", actor.address),
                ("device", actor.device),
                ("session", actor.session_id),
            )
            if value
        }
        if not origin:
            return None
        vault = Vault(actor.origin_key) if actor.origin_key else self._vault
        return vault.seal(_ORIGIN_PURPOSE, (str(row_id),), canonical_json(origin))

    async def _flush_forever(self) -> None:
        while True:
            await asyncio.sleep(_FLUSH_SECONDS)
            await self.flush()

    async def _purge_forever(self) -> None:
        while True:
            try:
                await self.purge()
            except Exception as e:
                LOGGER.error("No se pudo borrar lo vencido: %s", type(e).__name__)
            await asyncio.sleep(_PURGE_SECONDS)


def _clean(text: str) -> str:
    """Sin claves, por si llegó una adentro de otro texto, y de un largo razonable."""
    # PostgreSQL no guarda el carácter nulo ni medio carácter (`\ud800`).
    text = text.encode(errors="replace").decode().replace("\x00", "")
    text = redact_secrets(text)
    return text if len(text) <= _MAX_TEXT else f"{text[: _MAX_TEXT - 1]}…"


def _clean_detail(detail: Mapping[str, DetailValue]) -> dict[str, DetailValue]:
    return {
        _clean(name): _HIDDEN
        if _SECRET_NAME.search(name)
        else _clean(value)
        if isinstance(value, str)
        else value
        for name, value in detail.items()
    }
