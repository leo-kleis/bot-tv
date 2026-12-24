"""La auditoría para leerla: con nombres, con su origen abierto y con búsqueda."""

from __future__ import annotations

import asyncio
import csv
import io
import json
from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import TYPE_CHECKING
from zoneinfo import ZoneInfo

from bot_tv.admin.describe import describe_detail, describe_reason, describe_target
from bot_tv.audit import Category, Outcome
from bot_tv.audit.labels import CATEGORY_LABELS, OUTCOME_LABELS, label_action

if TYPE_CHECKING:
    from datetime import datetime

    from bot_tv.accounts import AppAccount
    from bot_tv.audit import AuditLog
    from bot_tv.audit.seal import AuditRow
    from bot_tv.database.repositories.activity_repo import (
        ActivityFilter,
        ActivityRepository,
        DaySummary,
    )

_SCAN_ROWS = 1000
NO_ACCOUNT_LABEL = "Sin cuenta"
_CSV_COLUMNS = (
    "Fecha",
    "Cuenta",
    "Grupo",
    "Acción",
    "Sobre",
    "Resultado",
    "Motivo",
    "Detalle",
    "Dirección",
    "Dispositivo",
)
# Una celda que empieza así es una fórmula para Excel, y puede escribirla cualquiera.
_FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


@dataclass(frozen=True, slots=True)
class ActivityRow:
    id: int
    at: datetime
    account_number: int | None
    # Nombre de la cuenta, o cómo se llama a quien no tiene.
    who: str
    category: str
    category_label: str
    action: str
    label: str
    target: str | None
    outcome: str
    reason: str | None
    # Qué es cada dato, y cuánto vale.
    detail: list[tuple[str, str]]
    address: str | None
    device: str | None
    session_id: str | None

    def matches(self, text: str) -> bool:
        parts = [self.who, self.label, self.target, self.reason]
        parts += [self.address, self.device, *(value for _, value in self.detail)]
        return text in " ".join(part for part in parts if part).lower()


class Activity:
    """Lee la auditoría para quien administra."""

    def __init__(self, repo: ActivityRepository, audit: AuditLog) -> None:
        self._repo = repo
        self._audit = audit

    async def find(
        self,
        chosen: ActivityFilter,
        text: str,
        before_id: int | None,
        limit: int,
        accounts: dict[int, AppAccount],
    ) -> tuple[list[ActivityRow], bool]:
        """Una página, y si hay más.

        La dirección y el equipo van cifrados: lo escrito se busca abriendo cada fila.
        """
        found: list[ActivityRow] = []
        async for page in self._read(chosen, before_id, accounts, limit, text):
            found += page
            if len(found) > limit:
                break
        return found[:limit], len(found) > limit

    async def count(self, chosen: ActivityFilter) -> int:
        return await self._repo.count(chosen)

    async def summarize_since(self, since: datetime) -> dict[int, DaySummary]:
        return await self._repo.summarize_since(since)

    async def _read(
        self,
        chosen: ActivityFilter,
        before_id: int | None,
        accounts: dict[int, AppAccount],
        limit: int,
        text: str,
    ) -> AsyncGenerator[list[ActivityRow]]:
        await self._audit.flush()
        size = _SCAN_ROWS if text else limit + 1
        while True:
            rows = await self._repo.find(chosen, before_id, size)
            # Abrir mil filas ocupa el procesador un rato: no debe frenar a los demás.
            opened = await asyncio.to_thread(self._open_all, rows, accounts)
            yield [row for row in opened if not text or row.matches(text)]
            if len(rows) < size:
                return
            before_id = rows[-1].id

    def _open_all(
        self, rows: list[AuditRow], accounts: dict[int, AppAccount]
    ) -> list[ActivityRow]:
        return [self._open(row, accounts) for row in rows]

    def _open(self, row: AuditRow, accounts: dict[int, AppAccount]) -> ActivityRow:
        number = row.account_number
        account = accounts.get(number) if number is not None else None
        origin = self._audit.open_origin(row, account.audit_key if account else None)
        if number is None:
            who = NO_ACCOUNT_LABEL
        else:
            who = account.name if account else f"Cuenta {number} (borrada)"
        detail = json.loads(row.detail)
        category = Category(row.category) if row.category in set(Category) else None
        return ActivityRow(
            id=row.id,
            at=row.at,
            account_number=number,
            who=who,
            category=row.category,
            category_label=CATEGORY_LABELS[category] if category else row.category,
            action=row.action,
            label=label_action(row.action),
            target=describe_target(row.target),
            outcome=row.outcome,
            reason=describe_reason(detail),
            detail=describe_detail(detail),
            address=origin.get("address"),
            device=origin.get("device"),
            session_id=origin.get("session"),
        )

    async def export(
        self,
        chosen: ActivityFilter,
        text: str,
        accounts: dict[int, AppAccount],
        zone: ZoneInfo | None,
    ) -> AsyncGenerator[bytes]:
        """Lo mismo que muestran los filtros, para una planilla."""
        # Con esta marca Excel sabe que las tildes vienen en UTF-8.
        yield "\ufeff".encode()
        yield _to_csv([_CSV_COLUMNS])
        async for page in self._read(chosen, None, accounts, _SCAN_ROWS, text):
            if page:
                yield _to_csv([_to_cells(row, zone) for row in page])


def _to_cells(row: ActivityRow, zone: ZoneInfo | None) -> tuple[str, ...]:
    return (
        row.at.astimezone(zone).strftime("%d-%m-%Y %H:%M:%S"),
        row.who,
        row.category_label,
        row.label,
        row.target or "",
        OUTCOME_LABELS[Outcome(row.outcome)],
        row.reason or "",
        "; ".join(f"{name}: {value}" for name, value in row.detail),
        row.address or "",
        row.device or "",
    )


def _to_csv(rows: list[tuple[str, ...]]) -> bytes:
    text = io.StringIO()
    # Excel en español separa con punto y coma.
    csv.writer(text, delimiter=";").writerows(
        [_disarm(cell) for cell in row] for row in rows
    )
    return text.getvalue().encode()


def _disarm(cell: str) -> str:
    return f"'{cell}" if cell.startswith(_FORMULA_STARTS) else cell
