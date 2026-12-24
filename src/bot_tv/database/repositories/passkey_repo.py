"""Llaves de acceso. La parte secreta nunca sale del equipo de la persona."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID

import asyncpg

from bot_tv.accounts.models import AppAccount
from bot_tv.database.repositories.account_repo import to_account
from bot_tv.database.repositories.base import BaseRepository


@dataclass(frozen=True, slots=True)
class Passkey:
    id: UUID
    name: str
    # Nombre del sitio donde se creó: solo sirve ahí.
    rp_id: str
    credential_id: bytes = field(repr=False)
    transports: tuple[str, ...]
    created_at: datetime
    last_used_at: datetime | None


@dataclass(frozen=True, slots=True)
class StoredPasskey:
    """Lo necesario para comprobar una respuesta, y de quién es la llave."""

    id: UUID
    account: AppAccount
    public_key: bytes
    sign_count: int


class PasskeyRepository(BaseRepository):
    """Tabla account_passkeys."""

    async def list_for(self, account_id: UUID) -> list[Passkey]:
        rows = await self._fetch(
            "SELECT * FROM account_passkeys WHERE account_id = $1 ORDER BY created_at",
            account_id,
            context_label="llaves de acceso",
        )
        return [
            Passkey(
                id=row["id"],
                name=row["name"],
                rp_id=row["rp_id"],
                credential_id=row["credential_id"],
                transports=tuple(row["transports"]),
                created_at=row["created_at"],
                last_used_at=row["last_used_at"],
            )
            for row in rows
        ]

    async def add(
        self,
        account_id: UUID,
        *,
        credential_id: bytes,
        public_key: bytes,
        sign_count: int,
        transports: Sequence[str],
        rp_id: str,
        name: str,
        limit: int,
    ) -> bool:
        """Guarda una llave. False si ya estaba o la cuenta llegó al máximo."""
        row = await self._fetchrow(
            """
            INSERT INTO account_passkeys (
                account_id, credential_id, public_key, sign_count, transports, rp_id,
                name
            )
            SELECT $1, $2, $3, $4, $5::text[], $6, $7
            WHERE (SELECT count(*) FROM account_passkeys WHERE account_id = $1) < $8
            ON CONFLICT (credential_id) DO NOTHING
            RETURNING id
            """,
            account_id,
            credential_id,
            public_key,
            sign_count,
            list(transports),
            rp_id,
            name,
            limit,
            context_label="llave nueva",
        )
        return row is not None

    async def find(self, credential_id: bytes, rp_id: str) -> StoredPasskey | None:
        row = await self._fetchrow(
            """
            SELECT a.*, k.id AS passkey_id, k.public_key, k.sign_count
            FROM account_passkeys k JOIN accounts a ON a.id = k.account_id
            WHERE k.credential_id = $1 AND k.rp_id = $2
            """,
            credential_id,
            rp_id,
            context_label="llave usada",
        )
        return _to_stored(row) if row else None

    async def mark_used(self, passkey_id: UUID, previous: int, current: int) -> bool:
        """Anota el uso. False si otra respuesta con la misma cuenta llegó primero."""
        row = await self._fetchrow(
            """
            UPDATE account_passkeys SET sign_count = $3, last_used_at = now()
            WHERE id = $1 AND sign_count = $2 RETURNING id
            """,
            passkey_id,
            previous,
            current,
            context_label="uso de una llave",
        )
        return row is not None

    async def remove(self, account_id: UUID, passkey_id: UUID) -> str | None:
        """Quita una llave y retorna su nombre. None si no es de esa cuenta."""
        row = await self._fetchrow(
            """
            DELETE FROM account_passkeys WHERE account_id = $1 AND id = $2
            RETURNING name
            """,
            account_id,
            passkey_id,
            context_label="quitar una llave",
        )
        return row["name"] if row else None


def _to_stored(row: asyncpg.Record) -> StoredPasskey:
    return StoredPasskey(
        id=row["passkey_id"],
        account=to_account(row),
        public_key=row["public_key"],
        sign_count=row["sign_count"],
    )
