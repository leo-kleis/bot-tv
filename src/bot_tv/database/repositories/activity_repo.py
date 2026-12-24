"""Buscar en la auditoría, para quien administra."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from bot_tv.audit.seal import AuditRow
from bot_tv.database.repositories.audit_repo import COLUMNS, to_row
from bot_tv.database.repositories.base import BaseRepository

# La fila de inicio sobra cuando ya está la de cómo terminó.
_ONE_PER_ACTION = """
    (a.outcome <> 'started' OR NOT EXISTS (
        SELECT 1 FROM audit_log r WHERE r.started_id = a.id
    ))
"""


@dataclass(frozen=True, slots=True)
class ActivityFilter:
    """Lo que se puede elegir. Sin nada, todo."""

    # 0: lo que hizo alguien sin cuenta, o el servidor.
    account_number: int | None = None
    category: str | None = None
    outcomes: tuple[str, ...] = ()
    since: datetime | None = None
    until: datetime | None = None


@dataclass(frozen=True, slots=True)
class DaySummary:
    """Lo que hizo una cuenta desde una hora."""

    actions: int = 0
    errors: int = 0
    questions: int = 0


class ActivityRepository(BaseRepository):
    """Tabla audit_log, solo para leer."""

    async def find(
        self, chosen: ActivityFilter, before_id: int | None, limit: int
    ) -> list[AuditRow]:
        """Una por acción, de la más nueva a la más antigua."""
        where, values = _build(chosen)
        if before_id is not None:
            values.append(before_id)
            where += f" AND a.id < ${len(values)}"
        values.append(limit)
        columns = ", ".join(f"a.{name.strip()}" for name in COLUMNS.split(","))
        # Los nombres son constantes; lo que se elige va como parámetro.
        query = f"""
            SELECT {columns} FROM audit_log a
            WHERE {where} ORDER BY a.id DESC LIMIT ${len(values)}
        """  # noqa: S608
        rows = await self._fetch(query, *values, context_label="actividad")
        return [to_row(row) for row in rows]

    async def count(self, chosen: ActivityFilter) -> int:
        where, values = _build(chosen)
        query = f"SELECT count(*) AS total FROM audit_log a WHERE {where}"  # noqa: S608
        row = await self._fetchrow(query, *values, context_label="total de actividad")
        return row["total"] if row else 0

    async def summarize_since(self, since: datetime) -> dict[int, DaySummary]:
        """Por número de cuenta."""
        rows = await self._fetch(
            f"""
            SELECT a.account_number,
                count(*) AS actions,
                count(*) FILTER (WHERE a.outcome IN ('refused', 'failed')) AS errors,
                count(*) FILTER (WHERE a.action = 'agent.ask') AS questions
            FROM audit_log a
            WHERE a.at >= $1 AND a.account_number IS NOT NULL AND {_ONE_PER_ACTION}
            GROUP BY a.account_number
            """,  # noqa: S608
            since,
            context_label="actividad del día",
        )
        return {
            row["account_number"]: DaySummary(
                row["actions"], row["errors"], row["questions"]
            )
            for row in rows
        }

    async def count_recent(
        self,
        since: datetime,
        *,
        actions: Sequence[str] = (),
        category: str | None = None,
        outcomes: Sequence[str],
        account_number: int | None = None,
    ) -> int:
        """Cuántas veces pasó algo desde una hora, para saber si hay que avisar."""
        row = await self._fetchrow(
            """
            SELECT count(*) AS total FROM audit_log
            WHERE at >= $1 AND outcome = ANY($2::text[])
                AND (cardinality($3::text[]) = 0 OR action = ANY($3::text[]))
                AND ($4::text IS NULL OR category = $4)
                AND ($5::int IS NULL OR account_number = $5)
            """,
            since,
            list(outcomes),
            list(actions),
            category,
            account_number,
            context_label="actividad reciente",
        )
        return row["total"] if row else 0


def _build(chosen: ActivityFilter) -> tuple[str, list[Any]]:
    clauses, values = [_ONE_PER_ACTION], []

    def add(clause: str, value: object) -> None:
        values.append(value)
        clauses.append(clause.format(f"${len(values)}"))

    if chosen.account_number == 0:
        clauses.append("a.account_number IS NULL")
    elif chosen.account_number is not None:
        add("a.account_number = {}", chosen.account_number)
    if chosen.category:
        add("a.category = {}", chosen.category)
    if chosen.outcomes:
        add("a.outcome = ANY({}::text[])", list(chosen.outcomes))
    if chosen.since:
        add("a.at >= {}", chosen.since)
    if chosen.until:
        add("a.at < {}", chosen.until)
    return " AND ".join(clauses), values
