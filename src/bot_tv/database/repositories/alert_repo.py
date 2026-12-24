"""Alertas para quien administra."""

from __future__ import annotations

import json
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import asyncpg

from bot_tv.database.repositories.base import BaseRepository


@dataclass(frozen=True, slots=True)
class Alert:
    id: int
    at: datetime
    kind: str
    account_number: int | None
    detail: dict[str, Any]


def _to_alert(row: asyncpg.Record) -> Alert:
    return Alert(
        id=row["id"],
        at=row["at"],
        kind=row["kind"],
        account_number=row["account_number"],
        detail=json.loads(row["detail"]),
    )


class AlertRepository(BaseRepository):
    """Tabla alerts."""

    async def add(
        self,
        kind: str,
        account_number: int | None,
        detail: Mapping[str, object],
        quiet: timedelta,
    ) -> Alert | None:
        """Agrega una. None si ya hubo otra igual hace menos de `quiet`.

        Tampoco si la cuenta se borró entretanto: de ella no queda nada.
        """
        row = await self._fetchrow(
            """
            INSERT INTO alerts (kind, account_number, detail)
            SELECT $1, $2::int, $3::jsonb
            WHERE NOT EXISTS (
                SELECT 1 FROM alerts WHERE kind = $1
                    AND account_number IS NOT DISTINCT FROM $2::int
                    AND at > now() - $4::interval
            ) AND (
                $2::int IS NULL OR EXISTS (SELECT 1 FROM accounts WHERE number = $2)
            )
            RETURNING *
            """,
            kind,
            account_number,
            json.dumps(detail),
            quiet,
            context_label="alerta",
        )
        return _to_alert(row) if row else None

    async def get_pending(self, limit: int) -> list[Alert]:
        rows = await self._fetch(
            """
            SELECT * FROM alerts WHERE reviewed_at IS NULL ORDER BY at DESC LIMIT $1
            """,
            limit,
            context_label="alertas por revisar",
        )
        return [_to_alert(row) for row in rows]

    async def count_pending(self) -> int:
        row = await self._fetchrow(
            "SELECT count(*) AS total FROM alerts WHERE reviewed_at IS NULL",
            context_label="cuántas alertas",
        )
        return row["total"] if row else 0

    async def review(self, alert_id: int) -> bool:
        row = await self._fetchrow(
            """
            UPDATE alerts SET reviewed_at = now()
            WHERE id = $1 AND reviewed_at IS NULL RETURNING id
            """,
            alert_id,
            context_label="alerta revisada",
        )
        return row is not None

    async def delete_older_than(self, retention: timedelta) -> None:
        await self._execute(
            "DELETE FROM alerts WHERE at < now() - $1::interval",
            retention,
            context_label="alertas vencidas",
        )
