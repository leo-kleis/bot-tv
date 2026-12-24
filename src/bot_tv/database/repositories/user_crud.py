from __future__ import annotations

import logging
from typing import TYPE_CHECKING

from bot_tv.database.repositories.base import AccountDataRepository

if TYPE_CHECKING:
    from bot_tv.database.user_cache import UserMemoryCache

LOGGER = logging.getLogger(__name__)


class UserCrudMixin(AccountDataRepository):
    """Las personas que conoce una cuenta.

    El nombre y la foto son públicos en Twitch y se guardan una vez (tabla users). A
    quién conoce cada cuenta, con su apodo y su marca de bot, es solo de ella
    (account_people).
    """

    async def upsert_user(
        self,
        user_id: str,
        username: str,
        display_name: str | None = None,
        cache: UserMemoryCache | None = None,
    ) -> None:
        """Guarda a una persona y la deja como conocida, sin tocar su apodo."""
        if cache is not None and not cache.needs_user_update(
            user_id, username, display_name
        ):
            return

        LOGGER.info(
            "DB UPDATE/INSERT usuario en PostgreSQL: %s (ID: %s)", username, user_id
        )
        await self._execute(
            """
            WITH person AS (
                INSERT INTO users (user_id, username, display_name)
                VALUES ($2, $3, $4)
                ON CONFLICT (user_id) DO UPDATE SET
                    username     = EXCLUDED.username,
                    display_name = EXCLUDED.display_name
                RETURNING user_id
            )
            INSERT INTO account_people (account_id, user_id)
            SELECT $1, user_id FROM person
            ON CONFLICT DO NOTHING
            """,
            self._account_id,
            user_id,
            username,
            display_name,
            context_label="upsert_user",
        )
        if cache is not None:
            cache.update_user(user_id, username, display_name)

    async def get_user_id_by_name(
        self, username: str, cache: UserMemoryCache | None = None
    ) -> str | None:
        """Devuelve el user_id de una persona conocida a partir de su username."""
        if cache is not None and cache.has_users:
            cached_id = cache.get_user_id_by_name(username)
            if cached_id is not None:
                return cached_id
        row = await self._fetchrow(
            """
            SELECT u.user_id
            FROM account_people p JOIN users u ON u.user_id = p.user_id
            WHERE p.account_id = $1 AND LOWER(u.username) = LOWER($2)
            """,
            self._account_id,
            username,
            context_label="get_user_id_by_name",
        )
        return row["user_id"] if row else None

    async def set_nickname(
        self, user_id: str, nickname: str | None, cache: UserMemoryCache | None = None
    ) -> None:
        """Establece o elimina el apodo que la cuenta le puso a una persona."""
        LOGGER.info("DB UPDATE apodo para user_id %s", user_id)
        await self._execute(
            """
            INSERT INTO account_people (account_id, user_id, nickname)
            VALUES ($1, $2, $3)
            ON CONFLICT (account_id, user_id)
            DO UPDATE SET nickname = EXCLUDED.nickname
            """,
            self._account_id,
            user_id,
            nickname,
            context_label="set_nickname",
        )
        if cache is not None:
            cache.set_nickname(user_id, nickname)

    async def is_user_bot(
        self, user_id: str, cache: UserMemoryCache | None = None
    ) -> bool:
        """Devuelve True si la cuenta marcó a esta persona como bot."""
        if cache is not None and cache.has_users:
            return cache.is_user_bot(user_id)
        row = await self._fetchrow(
            "SELECT is_bot FROM account_people WHERE account_id = $1 AND user_id = $2",
            self._account_id,
            user_id,
            context_label="is_user_bot",
        )
        return bool(row["is_bot"]) if row else False

    async def set_user_bot(
        self, user_id: str, is_bot: bool, cache: UserMemoryCache | None = None
    ) -> None:
        """Marca o desmarca a una persona como bot, solo para la cuenta."""
        LOGGER.info("DB UPDATE marca de bot para user_id %s: %s", user_id, is_bot)
        await self._execute(
            """
            INSERT INTO account_people (account_id, user_id, is_bot)
            VALUES ($1, $2, $3)
            ON CONFLICT (account_id, user_id) DO UPDATE SET is_bot = EXCLUDED.is_bot
            """,
            self._account_id,
            user_id,
            is_bot,
            context_label="set_user_bot",
        )
        if cache is not None:
            cache.set_user_bot(user_id, is_bot)

    async def get_users_info(
        self, user_ids: list[str]
    ) -> dict[str, dict[str, str | None]]:
        """Nombre visible y apodo de las personas conocidas entre los IDs dados."""
        if not user_ids:
            return {}
        rows = await self._fetch(
            """
            SELECT u.user_id, u.display_name, p.nickname
            FROM account_people p JOIN users u ON u.user_id = p.user_id
            WHERE p.account_id = $1 AND p.user_id = ANY($2::text[])
            """,
            self._account_id,
            user_ids,
            context_label="get_users_info",
        )
        return {
            row["user_id"]: {
                "display_name": row["display_name"],
                "nickname": row["nickname"],
            }
            for row in rows
        }

    async def get_profile_image_url(self, user_id: str) -> str | None:
        """Devuelve la URL del avatar de una persona conocida, o None si no existe."""
        row = await self._fetchrow(
            """
            SELECT u.profile_image_url
            FROM account_people p JOIN users u ON u.user_id = p.user_id
            WHERE p.account_id = $1 AND p.user_id = $2
            """,
            self._account_id,
            user_id,
            context_label="get_profile_image_url",
        )
        return row["profile_image_url"] if row else None

    async def set_profile_image_url(
        self, user_id: str, url: str, cache: UserMemoryCache | None = None
    ) -> None:
        """Guarda o actualiza la URL del avatar del usuario."""
        LOGGER.debug("DB UPDATE avatar para user_id %s en PostgreSQL", user_id)
        await self._execute(
            "UPDATE users SET profile_image_url = $1 WHERE user_id = $2",
            url,
            user_id,
            context_label="set_profile_image_url",
        )
        if cache is not None:
            cache.set_profile_image_url(user_id, url)
