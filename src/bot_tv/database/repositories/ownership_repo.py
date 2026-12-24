from __future__ import annotations

import asyncpg

from bot_tv.database.repositories.base import AccountDataRepository


class OwnershipRepository(AccountDataRepository):
    """Dice si algo que la cuenta no tiene es de otra.

    A quien pregunta se le responde siempre que no existe: esto es solo para dejar el
    intento en la auditoría. Se consulta después de no encontrar lo propio.
    """

    async def is_foreign_stream(self, stream_id: str) -> bool:
        return await self._is_foreign(
            """
            SELECT 1 FROM stream_sessions s
            JOIN account_channels c ON c.channel_id = s.channel_id
            WHERE s.stream_id = $2 AND c.account_id <> $1
            """,
            stream_id,
        )

    async def is_foreign_message(self, message_id: str) -> bool:
        try:
            return await self._is_foreign(
                """
                SELECT 1 FROM chat_history h
                JOIN account_channels c ON c.channel_id = h.channel_id
                WHERE h.id = $2::text::uuid AND c.account_id <> $1
                """,
                message_id,
            )
        except asyncpg.InvalidTextRepresentationError:
            return False

    async def is_foreign_person(self, username: str) -> bool:
        """Otra cuenta conoce a esta persona, y esta no."""
        return await self._is_foreign(
            """
            SELECT 1 FROM users u
            JOIN account_people p ON p.user_id = u.user_id
            WHERE lower(u.username) = lower($2) AND p.account_id <> $1
                AND NOT EXISTS (
                    SELECT 1 FROM account_people own
                    WHERE own.account_id = $1 AND own.user_id = u.user_id
                )
            """,
            username,
        )

    async def is_foreign_twitch_account(self, user_id: str) -> bool:
        return await self._is_foreign(
            "SELECT 1 FROM tokens WHERE user_id = $2 AND account_id <> $1", user_id
        )

    async def _is_foreign(self, query: str, value: str) -> bool:
        row = await self._fetchrow(
            query, self._account_id, value, context_label="dato de otra cuenta"
        )
        return row is not None
