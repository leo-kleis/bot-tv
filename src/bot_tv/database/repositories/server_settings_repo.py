"""Tabla server_settings. Los secretos llegan y salen cifrados."""

from __future__ import annotations

from collections.abc import Collection, Mapping

from bot_tv.database.repositories.base import BaseRepository


class ServerSettingsRepository(BaseRepository):
    """Ajustes de todo el servidor."""

    async def get_all(self) -> dict[str, str]:
        rows = await self._fetch(
            "SELECT name, value FROM server_settings",
            context_label="ajustes del servidor",
        )
        return {row["name"]: row["value"] for row in rows}

    async def save(self, values: Mapping[str, tuple[str, bool]]) -> None:
        """Guarda cada ajuste con su valor y si es secreto."""
        await self._execute(
            """
            INSERT INTO server_settings (name, value, is_secret, updated_at)
            SELECT *, now() FROM unnest($1::text[], $2::text[], $3::boolean[])
            ON CONFLICT (name) DO UPDATE SET
                value = EXCLUDED.value,
                is_secret = EXCLUDED.is_secret,
                updated_at = EXCLUDED.updated_at
            """,
            list(values),
            [value for value, _ in values.values()],
            [is_secret for _, is_secret in values.values()],
            context_label="guardar ajustes",
        )

    async def delete(self, names: Collection[str]) -> None:
        await self._execute(
            "DELETE FROM server_settings WHERE name = ANY($1::text[])",
            list(names),
            context_label="borrar ajustes",
        )
