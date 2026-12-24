from __future__ import annotations

import logging
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from bot_tv.config import SealError, get_vault
from bot_tv.database.repositories.base import BaseRepository

LOGGER = logging.getLogger(__name__)

_SEAL_PURPOSE = "account-secret"


class AccountSecretName(StrEnum):
    GEMINI_KEY = "gemini_key"


class AccountSecretRepository(BaseRepository):
    """Claves de otros servicios que cada cuenta trae (tabla account_secrets), cifradas.

    Atadas a su cuenta: la de una no se puede abrir como si fuera de otra.
    """

    async def get(self, account_id: UUID, name: AccountSecretName) -> str | None:
        found = await self._find(account_id, name)
        return found[0] if found else None

    async def get_saved_at(
        self, account_id: UUID, name: AccountSecretName
    ) -> datetime | None:
        """Desde cuándo está la clave, para mostrarlo en vez de ella."""
        found = await self._find(account_id, name)
        return found[1] if found else None

    async def _find(
        self, account_id: UUID, name: AccountSecretName
    ) -> tuple[str, datetime] | None:
        row = await self._fetchrow(
            """
            SELECT value, updated_at FROM account_secrets
            WHERE account_id = $1 AND name = $2
            """,
            account_id,
            name,
            context_label="clave de la cuenta",
        )
        if row is None:
            return None
        try:
            value = get_vault().unseal(
                _SEAL_PURPOSE, (str(account_id), name), row["value"]
            )
        except SealError:
            LOGGER.error("Una clave guardada no se puede abrir. Hay que ponerla.")
            return None
        return (value, row["updated_at"]) if value else None

    async def save(self, account_id: UUID, name: AccountSecretName, value: str) -> None:
        """Guarda una clave. Vacía, queda anotado que se quitó a propósito."""
        await self._execute(
            """
            INSERT INTO account_secrets (account_id, name, value) VALUES ($1, $2, $3)
            ON CONFLICT (account_id, name)
            DO UPDATE SET value = EXCLUDED.value, updated_at = now()
            """,
            account_id,
            name,
            self._seal(account_id, name, value),
            context_label="clave de la cuenta",
        )

    async def save_first(
        self, account_id: UUID, name: AccountSecretName, value: str
    ) -> None:
        """La guarda solo si la cuenta nunca tuvo una, ni la quitó."""
        await self._execute(
            """
            INSERT INTO account_secrets (account_id, name, value) VALUES ($1, $2, $3)
            ON CONFLICT DO NOTHING
            """,
            account_id,
            name,
            self._seal(account_id, name, value),
            context_label="clave de antes",
        )

    @staticmethod
    def _seal(account_id: UUID, name: AccountSecretName, value: str) -> str:
        return get_vault().seal(_SEAL_PURPOSE, (str(account_id), name), value)
