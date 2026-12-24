"""Entradas abiertas, en memoria para no consultar la base en cada petición."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable, Collection
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING
from uuid import UUID

from bot_tv.accounts.errors import AccessError, AccessProblem
from bot_tv.accounts.keys import KeyKind, KeyMaker
from bot_tv.accounts.models import AppAccount, Session, SignInMethod, Visitor
from bot_tv.accounts.throttle import FORGET_AFTER

if TYPE_CHECKING:
    from bot_tv.database.repositories.session_repo import (
        DeviceSession,
        SessionRepository,
    )

LOGGER = logging.getLogger(__name__)

SESSION_LIFETIME = timedelta(days=7)
CONFIRMATION_LIFETIME = timedelta(minutes=10)
UNVERIFIED_LIFETIME = timedelta(days=7)
# Cada cuánto se vuelve a preguntar a la base, por si otra copia de la app la cerró.
_RECHECK_SECONDS = 5 * 60.0
_PURGE_SECONDS = 24 * 60 * 60.0

type ClosedListener = Callable[[Collection[UUID]], None]


@dataclass(slots=True)
class _Kept:
    session: Session
    checked_at: float


@dataclass(frozen=True, slots=True)
class OpenedKeys:
    """Una entrada nueva y las claves que se guardan en el navegador."""

    session: Session
    session_key: str
    browser_key: str | None
    is_new_device: bool


def is_confirmed(session: Session) -> bool:
    """Si demostró quién es hace poco: lo piden los cambios delicados."""
    confirmed_at = session.confirmed_at
    if confirmed_at is None:
        return False
    return datetime.now(UTC) - confirmed_at < CONFIRMATION_LIFETIME


def require_confirmed(session: Session) -> None:
    """Falla si hay que preguntarle de nuevo quién es."""
    if not is_confirmed(session):
        raise AccessError(AccessProblem.NOT_CONFIRMED)


class SessionStore:
    """Abre, reconoce y cierra entradas."""

    def __init__(self, repo: SessionRepository, keys: KeyMaker) -> None:
        self._repo = repo
        self._keys = keys
        self._kept: dict[bytes, _Kept] = {}
        # Las que ya no están abiertas: insistir con su clave no gasta otra consulta.
        self._gone: dict[bytes, float] = {}
        # Una lectura a medias no debe revivir una entrada que se está cerrando.
        self._lock = asyncio.Lock()
        self._listeners: list[ClosedListener] = []
        self._purge_task: asyncio.Task[None] | None = None

    def on_closed(self, listener: ClosedListener) -> None:
        """Avisa qué entradas se cerraron, para cortar su conexión en vivo."""
        self._listeners.append(listener)

    async def open(
        self,
        session_id: UUID,
        account: AppAccount,
        visitor: Visitor,
        method: SignInMethod,
    ) -> OpenedKeys | None:
        """Abre una entrada. None si la cuenta cambió o ya no puede entrar."""
        session_key, fingerprint = self._keys.new(KeyKind.SESSION)
        browser, browser_key = visitor.browser, None
        if browser is None:
            browser_key, browser = self._keys.new(KeyKind.BROWSER)
        async with self._lock:
            opened = await self._repo.open(
                session_id,
                account,
                fingerprint,
                browser,
                device=visitor.device,
                address=visitor.address,
                method=method,
                lifetime=SESSION_LIFETIME,
            )
            if opened is None:
                return None
            self._kept[fingerprint] = _Kept(opened.session, time.monotonic())
        return OpenedKeys(
            opened.session, session_key, browser_key, opened.is_new_device
        )

    async def find(self, session_key: str | None) -> Session | None:
        """La entrada de una clave, si sigue abierta."""
        fingerprint = self._keys.read(KeyKind.SESSION, session_key)
        if fingerprint is None:
            return None
        if session := self._recent(fingerprint):
            return session
        if self._is_gone(fingerprint):
            return None
        async with self._lock:
            if session := self._recent(fingerprint):
                return session
            session = await self._repo.touch(fingerprint)
            if session is None:
                self._drop([fingerprint])
                self._gone[fingerprint] = time.monotonic()
                return None
            self._kept[fingerprint] = _Kept(session, time.monotonic())
            return session

    def _recent(self, fingerprint: bytes) -> Session | None:
        kept = self._kept.get(fingerprint)
        if kept is None or kept.session.expires_at <= datetime.now(UTC):
            return None
        is_recent = time.monotonic() - kept.checked_at < _RECHECK_SECONDS
        return kept.session if is_recent else None

    def _is_gone(self, fingerprint: bytes) -> bool:
        oldest = time.monotonic() - _RECHECK_SECONDS
        self._gone = {f: seen for f, seen in self._gone.items() if seen > oldest}
        return fingerprint in self._gone

    async def confirm(self, session: Session) -> None:
        """La persona acaba de demostrar de nuevo quién es."""
        async with self._lock:
            await self._repo.confirm(session.id)
            for kept in self._kept.values():
                if kept.session.id == session.id:
                    confirmed = replace(kept.session, confirmed_at=datetime.now(UTC))
                    kept.session = confirmed

    async def list_open(self, account_id: UUID) -> list[DeviceSession]:
        return await self._repo.list_open(account_id)

    async def close(self, session: Session) -> None:
        """Cierra una sola entrada: "Cerrar sesión"."""
        async with self._lock:
            await self._repo.close(session.account.id, [session.id])
            self._drop([f for f, k in self._kept.items() if k.session.id == session.id])

    async def close_one(self, account_id: UUID, session_id: UUID) -> None:
        """Cierra una entrada de una cuenta, abierta en otro navegador."""
        async with self._lock:
            await self._repo.close(account_id, [session_id])
            self._drop([f for f, k in self._kept.items() if k.session.id == session_id])

    async def close_all(self, account_id: UUID, except_id: UUID | None = None) -> None:
        """Cierra las entradas de una cuenta, salvo una si se indica."""
        async with self._lock:
            await self._repo.close_all(account_id, except_id)
            self._drop(
                [
                    fingerprint
                    for fingerprint, kept in self._kept.items()
                    if kept.session.account.id == account_id
                    and kept.session.id != except_id
                ]
            )

    async def forget_device(self, account_id: UUID, device_id: UUID) -> bool:
        """Cierra lo que tenga abierto un navegador, que pasa a ser desconocido."""
        async with self._lock:
            was_known = await self._repo.forget_device(account_id, device_id)
            self._drop(
                [
                    fingerprint
                    for fingerprint, kept in self._kept.items()
                    if kept.session.account.id == account_id
                    and kept.session.device_id == device_id
                ]
            )
            return was_known

    async def forget_other_devices(self, account_id: UUID, kept: Session) -> None:
        """Deja abierto solo el navegador de esta entrada."""
        async with self._lock:
            await self._repo.forget_other_devices(account_id, kept.device_id)
            self._drop(
                [
                    fingerprint
                    for fingerprint, item in self._kept.items()
                    if item.session.account.id == account_id
                    and item.session.device_id != kept.device_id
                ]
            )

    async def recheck(self, account_id: UUID) -> None:
        """Vuelve a leer la cuenta en su próxima petición: algo suyo cambió."""
        async with self._lock:
            for kept in self._kept.values():
                if kept.session.account.id == account_id:
                    kept.checked_at = float("-inf")

    def _drop(self, fingerprints: Collection[bytes]) -> None:
        closed = [self._kept.pop(f) for f in fingerprints if f in self._kept]
        if not closed:
            return
        ids = [kept.session.id for kept in closed]
        for listener in self._listeners:
            listener(ids)

    def start(self) -> None:
        """Empieza a borrar, una vez al día, lo que vence."""
        self._purge_task = asyncio.create_task(self._purge_forever())

    async def stop(self) -> None:
        if self._purge_task:
            self._purge_task.cancel()
            await asyncio.gather(self._purge_task, return_exceptions=True)
            self._purge_task = None

    async def purge(self) -> None:
        """Borra lo vencido y avisa de las entradas que terminaron."""
        now = datetime.now(UTC)
        self._drop([f for f, k in self._kept.items() if k.session.expires_at <= now])
        await self._repo.purge(UNVERIFIED_LIFETIME, FORGET_AFTER)

    async def _purge_forever(self) -> None:
        while True:
            try:
                await self.purge()
            except Exception as e:
                LOGGER.error("No se pudo borrar lo vencido: %s", type(e).__name__)
            await asyncio.sleep(_PURGE_SECONDS)
