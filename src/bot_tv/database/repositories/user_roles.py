from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from bot_tv.database.repositories.base import AccountDataRepository, to_iso_str

if TYPE_CHECKING:
    import asyncpg

    from bot_tv.database.user_cache import UserMemoryCache

LOGGER = logging.getLogger(__name__)


class UserRolesMixin(AccountDataRepository):
    """Roles de las personas en el canal de la cuenta."""

    async def preload_cache(self, cache: UserMemoryCache) -> None:
        """Precarga las personas que conoce la cuenta y sus roles en el canal."""

        async def _fetch_all(
            conn: asyncpg.Connection,
        ) -> tuple[list[asyncpg.Record], list[asyncpg.Record]]:
            users_rows = await conn.fetch(
                """
                SELECT u.user_id, u.username, u.display_name, p.is_bot, p.nickname,
                       u.profile_image_url
                FROM account_people p JOIN users u ON u.user_id = p.user_id
                WHERE p.account_id = $1
                """,
                self._account_id,
            )
            roles_rows = await conn.fetch(
                """
                SELECT user_id, followed_at, unfollowed_at, is_moderator, is_vip,
                       is_subscriber, sub_tier, gifter_id
                FROM channel_users WHERE channel_id = $1
                """,
                self._channel_id,
            )
            return users_rows, roles_rows

        users_rows, roles_rows = await self._with_retry(
            _fetch_all, context_label="preload_cache"
        )
        cache.preload(users_rows, roles_rows)
        LOGGER.info(
            "Caché en memoria precargada con %d usuarios y %d asignaciones de roles.",
            len(users_rows),
            len(roles_rows),
        )

    async def get_user_roles(
        self, user_id: str, cache: UserMemoryCache | None = None
    ) -> dict[str, Any] | None:
        """Devuelve los roles (moderador, VIP, suscriptor) de una persona conocida."""
        if cache is not None and cache.has_users:
            cached_roles = cache.get_user_roles(user_id)
            if cached_roles is not None:
                return cached_roles
        row = await self._fetchrow(
            """
            SELECT cu.is_moderator, cu.is_vip, cu.is_subscriber, cu.sub_tier
            FROM account_people p
            LEFT JOIN channel_users cu
                ON cu.user_id = p.user_id AND cu.channel_id = $2
            WHERE p.account_id = $1 AND p.user_id = $3
            """,
            self._account_id,
            self._channel_id,
            user_id,
            context_label="get_user_roles",
        )

        if not row:
            return None
        return {
            "is_moderator": bool(row["is_moderator"]),
            "is_vip": bool(row["is_vip"]),
            "is_subscriber": bool(row["is_subscriber"]),
            "sub_tier": row["sub_tier"],
        }

    async def get_user_detail_by_name(
        self, username: str, cache: UserMemoryCache | None = None
    ) -> dict[str, Any] | None:
        """Roles y seguimiento de una persona conocida, por su nombre."""
        if cache is not None and cache.has_users:
            cached_detail = cache.get_user_detail_by_name(username)
            if cached_detail is not None:
                return cached_detail

        row = await self._fetchrow(
            """
            SELECT u.user_id, u.username, u.display_name, p.nickname, p.is_bot,
                   COALESCE(cu.is_moderator, FALSE) AS is_moderator,
                   COALESCE(cu.is_vip, FALSE) AS is_vip,
                   COALESCE(cu.is_subscriber, FALSE) AS is_subscriber,
                   cu.sub_tier, cu.followed_at, cu.unfollowed_at
            FROM account_people p
            JOIN users u ON u.user_id = p.user_id
            LEFT JOIN channel_users cu
                ON cu.user_id = p.user_id AND cu.channel_id = $2
            WHERE p.account_id = $1 AND LOWER(u.username) = LOWER($3)
            """,
            self._account_id,
            self._channel_id,
            username,
            context_label="get_user_detail_by_name",
        )
        if not row:
            return None
        result = dict(row)
        result["followed_at"] = to_iso_str(result.get("followed_at"))
        result["unfollowed_at"] = to_iso_str(result.get("unfollowed_at"))
        return result

    async def set_moderator_and_vip(
        self,
        user_id: str,
        *,
        is_moderator: bool,
        is_vip: bool,
        cache: UserMemoryCache | None = None,
    ) -> None:
        """Guarda cómo quedaron en Twitch estos dos roles, sin tocar los demás."""
        LOGGER.info(
            "DB UPDATE roles para user_id %s (mod=%s, vip=%s)",
            user_id,
            is_moderator,
            is_vip,
        )
        await self._execute(
            """
            INSERT INTO channel_users (channel_id, user_id, is_moderator, is_vip)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (channel_id, user_id) DO UPDATE SET
                is_moderator = EXCLUDED.is_moderator,
                is_vip       = EXCLUDED.is_vip
            """,
            self._channel_id,
            user_id,
            is_moderator,
            is_vip,
            context_label="set_moderator_and_vip",
        )
        if cache is not None:
            cache.set_moderator_and_vip(user_id, is_moderator, is_vip)

    async def save_channel_roles(
        self,
        user_id: str,
        *,
        is_moderator: bool,
        is_vip: bool,
        is_subscriber: bool,
        sub_tier: str | None,
        gifter_id: str | None,
        cache: UserMemoryCache | None = None,
    ) -> bool:
        """Guarda todos los roles que informó Twitch. Retorna si alguno cambió."""
        roles = (is_moderator, is_vip, is_subscriber, sub_tier, gifter_id)
        if cache is not None and cache.has_roles(user_id, *roles):
            return False
        result = await self._execute(
            """
            INSERT INTO channel_users (
                channel_id, user_id, is_moderator, is_vip, is_subscriber, sub_tier,
                gifter_id
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (channel_id, user_id) DO UPDATE SET
                is_moderator  = EXCLUDED.is_moderator,
                is_vip        = EXCLUDED.is_vip,
                is_subscriber = EXCLUDED.is_subscriber,
                sub_tier      = EXCLUDED.sub_tier,
                gifter_id     = EXCLUDED.gifter_id
            WHERE (
                channel_users.is_moderator, channel_users.is_vip,
                channel_users.is_subscriber, channel_users.sub_tier,
                channel_users.gifter_id
            ) IS DISTINCT FROM (
                EXCLUDED.is_moderator, EXCLUDED.is_vip, EXCLUDED.is_subscriber,
                EXCLUDED.sub_tier, EXCLUDED.gifter_id
            )
            """,
            self._channel_id,
            user_id,
            *roles,
            context_label="save_channel_roles",
        )
        if cache is not None:
            cache.set_roles(user_id, *roles)
        return result != "INSERT 0 0"
