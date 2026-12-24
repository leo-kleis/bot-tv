from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from bot_tv.database.repositories.base import (
    AccountDataRepository,
    escape_like,
    to_iso_str,
    to_utc_datetime,
)

if TYPE_CHECKING:
    import asyncpg

    from bot_tv.database.user_cache import UserMemoryCache

LOGGER = logging.getLogger(__name__)


class ChannelUserRepository(AccountDataRepository):
    """Seguidores y roles en el canal de la cuenta (tabla channel_users)."""

    async def get_follower_ids(self, cache: UserMemoryCache | None = None) -> set[str]:
        """Devuelve el conjunto de user_id que siguen al canal."""
        if cache is not None and cache.has_users:
            return cache.get_follower_ids()
        rows = await self._fetch(
            "SELECT user_id FROM channel_users "
            "WHERE channel_id = $1 "
            "AND followed_at IS NOT NULL AND unfollowed_at IS NULL",
            self._channel_id,
            context_label="get_follower_ids",
        )
        return {row["user_id"] for row in rows}

    async def set_user_follow_status(
        self,
        user_id: str,
        followed_at: datetime | str | None,
        *,
        cache: UserMemoryCache | None = None,
    ) -> None:
        """Actualiza el estado de follow individual de un usuario en DB y caché."""
        dt_followed = to_utc_datetime(followed_at)
        iso_followed = to_iso_str(followed_at)

        query = """
            INSERT INTO channel_users (
                channel_id, user_id, followed_at, unfollowed_at
            )
            VALUES ($1, $2, $3, NULL)
            ON CONFLICT (channel_id, user_id) DO UPDATE SET
                followed_at = EXCLUDED.followed_at,
                unfollowed_at = NULL
        """
        await self._execute(
            query,
            self._channel_id,
            user_id,
            dt_followed,
            context_label="set_user_follow_status",
        )

        if cache is not None:
            cache.set_user_follow_status(user_id, iso_followed)

    async def sync_followers(
        self,
        new_followers: list[tuple[str, str, str | None]],
        unfollowed_ids: list[str] | None = None,
        cache: UserMemoryCache | None = None,
    ) -> None:
        """Sincroniza solo las diferencias con la DB usando batch operations.

        new_followers: seguidores NUEVOS que no estaban en la DB.
        unfollowed_ids: IDs que dejaron de seguir desde la última sync.
        """
        if not new_followers and not unfollowed_ids:
            return

        now_dt = datetime.now(UTC)
        now_iso = now_dt.isoformat()
        deduped_unfollows = (
            list(dict.fromkeys(unfollowed_ids)) if unfollowed_ids else []
        )

        # Deduplicar por user_id para evitar CardinalityViolationError en UNNEST+UPSERT.
        deduped_followers: dict[str, tuple[str, datetime | None]] = {}
        for uid, uname, fat in new_followers:
            deduped_followers[uid] = (uname, to_utc_datetime(fat))

        # En orden: dos cuentas con seguidores en común no se bloquean entre sí.
        new_uids = sorted(deduped_followers)
        new_usernames = [deduped_followers[uid][0] for uid in new_uids]
        new_followed_ats = [deduped_followers[uid][1] for uid in new_uids]

        LOGGER.info(
            "DB BATCH UPDATE seguidores canal %s: %d nuevos, %d unfollows",
            self._channel_id,
            len(new_uids),
            len(deduped_unfollows),
        )

        async def _apply_sync(conn: asyncpg.Connection) -> None:
            if deduped_unfollows:
                await conn.execute(
                    """
                    UPDATE channel_users AS cu
                    SET unfollowed_at = $1
                    FROM UNNEST($3::text[]) AS batch(user_id)
                    WHERE cu.channel_id = $2 AND cu.user_id = batch.user_id
                    """,
                    now_dt,
                    self._channel_id,
                    deduped_unfollows,
                )

            if new_uids:
                await conn.execute(
                    """
                    INSERT INTO users (user_id, username)
                    SELECT * FROM UNNEST($1::text[], $2::text[])
                    ON CONFLICT (user_id)
                    DO UPDATE SET username = EXCLUDED.username
                    WHERE users.username IS DISTINCT FROM EXCLUDED.username
                    """,
                    new_uids,
                    new_usernames,
                )
                await conn.execute(
                    """
                    INSERT INTO account_people (account_id, user_id)
                    SELECT $1, UNNEST($2::text[])
                    ON CONFLICT DO NOTHING
                    """,
                    self._account_id,
                    new_uids,
                )
                await conn.execute(
                    """
                    INSERT INTO channel_users (
                        channel_id, user_id, followed_at, unfollowed_at
                    )
                    SELECT $1, batch.user_id, batch.followed_at, NULL
                    FROM UNNEST($2::text[], $3::timestamptz[])
                        AS batch(user_id, followed_at)
                    ON CONFLICT (channel_id, user_id) DO UPDATE SET
                        followed_at   = EXCLUDED.followed_at,
                        unfollowed_at = NULL
                    """,
                    self._channel_id,
                    new_uids,
                    new_followed_ats,
                )

        await self._with_transaction(_apply_sync, context_label="sync_followers")

        if cache is not None:
            cache.sync_followers(new_followers, deduped_unfollows or None, now_iso)

    async def get_follower_stats(self) -> dict[str, int] | None:
        """Devuelve las estadísticas de seguidores (excluyendo bots)."""
        query = """
            SELECT COUNT(*) as total_records,
                   SUM(CASE WHEN cu.unfollowed_at IS NULL
                            THEN 1 ELSE 0 END) as active_followers,
                   SUM(CASE WHEN cu.unfollowed_at IS NOT NULL
                            THEN 1 ELSE 0 END) as unfollowers
            FROM channel_users cu
            LEFT JOIN account_people p
                ON p.user_id = cu.user_id AND p.account_id = $1
            WHERE cu.channel_id = $2 AND p.is_bot IS NOT TRUE
        """
        row = await self._fetchrow(
            query,
            self._account_id,
            self._channel_id,
            context_label="get_follower_stats",
        )
        if not row or row["total_records"] == 0:
            return None
        return {
            "total_records": row["total_records"] or 0,
            "active_followers": row["active_followers"] or 0,
            "unfollowers": row["unfollowers"] or 0,
        }

    async def search_followers(
        self,
        search_term: str,
        active_only: bool = False,
        limit: int = 10,
    ) -> list[dict[str, Any]]:
        """Busca seguidores en base a un término de búsqueda (coincidencia en users)."""
        limit = max(1, min(limit, 100))
        like_pattern = f"%{escape_like(search_term)}%"
        query = """
            SELECT u.username, u.display_name, p.nickname,
                   cu.followed_at, cu.unfollowed_at
            FROM channel_users cu
            JOIN users u ON cu.user_id = u.user_id
            LEFT JOIN account_people p
                ON p.user_id = cu.user_id AND p.account_id = $1
            WHERE cu.channel_id = $2 AND p.is_bot IS NOT TRUE AND (
                u.username ILIKE $3 ESCAPE '\\' OR
                u.display_name ILIKE $3 ESCAPE '\\' OR
                p.nickname ILIKE $3 ESCAPE '\\'
            )
        """
        if active_only:
            query += " AND cu.unfollowed_at IS NULL"
        query += " ORDER BY cu.followed_at DESC NULLS LAST LIMIT $4"

        rows = await self._fetch(
            query,
            self._account_id,
            self._channel_id,
            like_pattern,
            limit,
            context_label="search_followers",
        )
        return [
            {
                **dict(row),
                "followed_at": to_iso_str(row["followed_at"]),
                "unfollowed_at": to_iso_str(row["unfollowed_at"]),
            }
            for row in rows
        ]

    async def get_recent_followers(
        self, limit: int = 5, active_only: bool = True
    ) -> list[dict[str, Any]]:
        """Obtiene los seguidores más recientes (activos por defecto)."""
        limit = max(1, min(limit, 100))
        query = """
            SELECT u.username, u.display_name, p.nickname,
                   cu.followed_at, cu.unfollowed_at
            FROM channel_users cu
            JOIN users u ON cu.user_id = u.user_id
            LEFT JOIN account_people p
                ON p.user_id = cu.user_id AND p.account_id = $1
            WHERE cu.channel_id = $2 AND p.is_bot IS NOT TRUE
        """
        if active_only:
            query += " AND cu.unfollowed_at IS NULL"
        query += " ORDER BY cu.followed_at DESC NULLS LAST LIMIT $3"

        rows = await self._fetch(
            query,
            self._account_id,
            self._channel_id,
            limit,
            context_label="get_recent_followers",
        )
        return [
            {
                **dict(row),
                "followed_at": to_iso_str(row["followed_at"]),
                "unfollowed_at": to_iso_str(row["unfollowed_at"]),
            }
            for row in rows
        ]

    async def get_recent_unfollowers(self, limit: int = 5) -> list[dict[str, Any]]:
        """Obtiene la lista de los usuarios que han dejado de seguir el canal."""
        limit = max(1, min(limit, 100))
        query = """
            SELECT u.username, u.display_name, p.nickname,
                   cu.followed_at, cu.unfollowed_at
            FROM channel_users cu
            JOIN users u ON cu.user_id = u.user_id
            LEFT JOIN account_people p
                ON p.user_id = cu.user_id AND p.account_id = $1
            WHERE cu.channel_id = $2 AND cu.unfollowed_at IS NOT NULL
            ORDER BY cu.unfollowed_at DESC LIMIT $3
        """
        rows = await self._fetch(
            query,
            self._account_id,
            self._channel_id,
            limit,
            context_label="get_recent_unfollowers",
        )
        return [
            {
                **dict(row),
                "followed_at": to_iso_str(row["followed_at"]),
                "unfollowed_at": to_iso_str(row["unfollowed_at"]),
            }
            for row in rows
        ]

    async def upsert_channel_user_roles(
        self,
        user_id: str,
        is_moderator: bool,
        is_vip: bool,
        is_subscriber: bool,
        cache: UserMemoryCache | None = None,
    ) -> None:
        """Registra o actualiza los roles específicos del canal para un usuario."""
        if cache is not None and cache.has_badges(
            user_id, is_moderator, is_vip, is_subscriber
        ):
            return

        query = """
            INSERT INTO channel_users (
                channel_id, user_id, is_moderator, is_vip, is_subscriber
            )
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (channel_id, user_id)
            DO UPDATE SET is_moderator = EXCLUDED.is_moderator,
                          is_vip = EXCLUDED.is_vip,
                          is_subscriber = EXCLUDED.is_subscriber
        """
        await self._execute(
            query,
            self._channel_id,
            user_id,
            is_moderator,
            is_vip,
            is_subscriber,
            context_label="upsert_channel_user_roles",
        )

        if cache is not None:
            cache.set_badges(user_id, is_moderator, is_vip, is_subscriber)
