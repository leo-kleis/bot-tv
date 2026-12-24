from __future__ import annotations

from uuid import UUID

from bot_tv.database.repositories.base import BaseRepository


class ProfileRepository(BaseRepository):
    """Nombre y foto de personas de Twitch, aunque la cuenta no tenga canal todavía."""

    async def save(
        self,
        account_id: UUID,
        user_id: str,
        username: str,
        display_name: str | None,
        image_url: str | None,
    ) -> None:
        """Guarda un perfil y lo deja entre los que la cuenta conoce."""
        await self._execute(
            """
            WITH person AS (
                INSERT INTO users (user_id, username, display_name, profile_image_url)
                VALUES ($2, $3, $4, $5)
                ON CONFLICT (user_id) DO UPDATE SET
                    username = EXCLUDED.username,
                    display_name = EXCLUDED.display_name,
                    profile_image_url = coalesce(
                        EXCLUDED.profile_image_url, users.profile_image_url
                    )
                RETURNING user_id
            )
            INSERT INTO account_people (account_id, user_id)
            SELECT $1, user_id FROM person
            ON CONFLICT DO NOTHING
            """,
            account_id,
            user_id,
            username,
            display_name,
            image_url,
            context_label="perfil de Twitch",
        )

    async def find_picture(self, account_id: UUID, user_id: str) -> str | None:
        """Dirección de la foto de alguien que la cuenta conoce."""
        row = await self._fetchrow(
            """
            SELECT u.profile_image_url
            FROM account_people p JOIN users u ON u.user_id = p.user_id
            WHERE p.account_id = $1 AND p.user_id = $2
            """,
            account_id,
            user_id,
            context_label="foto de perfil",
        )
        return row["profile_image_url"] if row else None
