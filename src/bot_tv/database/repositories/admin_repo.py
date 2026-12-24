"""Las cuentas del servidor, vistas por quien lo administra."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

import asyncpg

from bot_tv.accounts.models import AppAccount
from bot_tv.database.repositories.account_repo import to_account
from bot_tv.database.repositories.base import BaseRepository


@dataclass(frozen=True, slots=True)
class AccountSummary:
    account: AppAccount
    created_at: datetime
    # Usuario de Twitch de su canal, y su id para la foto.
    channel: str | None
    twitch_id: str | None
    last_seen_at: datetime | None


_SUMMARY = """
    SELECT a.*, t.username AS channel, t.user_id AS twitch_id,
        greatest(
            (SELECT max(s.last_seen_at) FROM account_sessions s
                WHERE s.account_id = a.id),
            (SELECT max(d.last_seen_at) FROM account_devices d
                WHERE d.account_id = a.id)
        ) AS last_seen_at
    FROM accounts a
    LEFT JOIN tokens t ON t.account_id = a.id AND t.role = 'broadcaster'
"""


def _to_summary(row: asyncpg.Record) -> AccountSummary:
    return AccountSummary(
        account=to_account(row),
        created_at=row["created_at"],
        channel=row["channel"],
        twitch_id=row["twitch_id"],
        last_seen_at=row["last_seen_at"],
    )


class AdminRepository(BaseRepository):
    """Tabla accounts, de todos."""

    async def list_accounts(self) -> list[AccountSummary]:
        rows = await self._fetch(
            f"{_SUMMARY} ORDER BY a.number", context_label="todas las cuentas"
        )
        return [_to_summary(row) for row in rows]

    async def find_account(self, number: int) -> AccountSummary | None:
        row = await self._fetchrow(
            f"{_SUMMARY} WHERE a.number = $1", number, context_label="una cuenta"
        )
        return _to_summary(row) if row else None

    async def set_active(self, account_id: UUID, *, is_active: bool) -> None:
        """Suspende o reactiva. A quien administra no se le puede suspender."""
        await self._execute(
            "UPDATE accounts SET status = $2 WHERE id = $1 AND NOT is_owner",
            account_id,
            "active" if is_active else "suspended",
            context_label="estado de una cuenta",
        )
