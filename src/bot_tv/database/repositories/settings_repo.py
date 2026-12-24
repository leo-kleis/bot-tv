from __future__ import annotations

import time
from typing import TYPE_CHECKING

from bot_tv.database.repositories.base import AccountDataRepository

if TYPE_CHECKING:
    import asyncpg

    from bot_tv.context import AccountContext

_API_LOG_RETENTION_SECONDS = 86_400.0
_API_LOG_PURGE_INTERVAL_SECONDS = 3_600.0


class SettingsRepository(AccountDataRepository):
    """El agente de una cuenta: el modelo que eligió y lo que ha consumido."""

    def __init__(self, db: asyncpg.Pool, context: AccountContext) -> None:
        super().__init__(db, context)
        self._last_log_purge_monotonic: float | None = None

    async def get_agent_model(self) -> str | None:
        """Modelo que eligió la cuenta. None si no ha elegido uno."""
        row = await self._fetchrow(
            "SELECT agent_model FROM accounts WHERE id = $1",
            self._account_id,
            context_label="get_agent_model",
        )
        return row["agent_model"] if row else None

    async def set_agent_model(self, model: str) -> None:
        await self._execute(
            "UPDATE accounts SET agent_model = $2 WHERE id = $1",
            self._account_id,
            model,
            context_label="set_agent_model",
        )

    async def log_api_consumption(
        self, model: str, timestamp: float, type_str: str
    ) -> None:
        """Registra consumo de API amortizando la purga de registros expirados."""
        now_monotonic = time.monotonic()
        should_purge = (
            self._last_log_purge_monotonic is None
            or (now_monotonic - self._last_log_purge_monotonic)
            >= _API_LOG_PURGE_INTERVAL_SECONDS
        )
        if should_purge:
            cutoff = time.time() - _API_LOG_RETENTION_SECONDS
            query = """
                WITH purged AS (
                    DELETE FROM api_consumption_log WHERE timestamp <= $5
                )
                INSERT INTO api_consumption_log (account_id, model, timestamp, type)
                VALUES ($1, $2, $3, $4)
            """
            await self._execute(
                query,
                self._account_id,
                model,
                timestamp,
                type_str,
                cutoff,
                context_label="log_api_consumption_purge",
            )
            self._last_log_purge_monotonic = now_monotonic
            return

        await self._execute(
            "INSERT INTO api_consumption_log (account_id, model, timestamp, type) "
            "VALUES ($1, $2, $3, $4)",
            self._account_id,
            model,
            timestamp,
            type_str,
            context_label="log_api_consumption",
        )

    async def get_api_consumption_history(self) -> list[tuple[str, float, str]]:
        """Obtiene el consumo de la cuenta en las últimas 24 horas."""
        cutoff = time.time() - _API_LOG_RETENTION_SECONDS
        query = """
            WITH purged AS (
                DELETE FROM api_consumption_log WHERE timestamp <= $1
            )
            SELECT model, timestamp, type
            FROM api_consumption_log
            WHERE timestamp > $1 AND account_id = $2
            ORDER BY timestamp ASC
        """
        rows = await self._fetch(
            query,
            cutoff,
            self._account_id,
            context_label="get_api_consumption_history",
        )
        self._last_log_purge_monotonic = time.monotonic()
        return [(row["model"], row["timestamp"], row["type"]) for row in rows]
