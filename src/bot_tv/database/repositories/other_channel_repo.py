"""Lo que una cuenta guardó de un canal ajeno que modera.

Solo lee de `visited_*` y de los apodos propios, siempre con la cuenta. Las tablas del
canal propio (`chat_history`, `channel_users`, `stream_sessions`...) no llevan cuenta:
las filas de este canal, si las hay, son de otra persona que también usa la app.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

import asyncpg

from bot_tv.database.repositories.base import (
    BaseRepository,
    to_iso_str,
    to_utc_datetime,
)

# El directo pedido. Sin una muestra nueva en tres minutos, ya no se está viendo.
_STREAM = """
    stream AS (
        SELECT s.stream_id, s.channel_id, s.title, s.category_name, s.started_at,
            s.last_seen_at, c.cleared_at,
            s.last_seen_at > now() - interval '3 minutes' AS is_live
        FROM visited_streams s
        JOIN visited_channels c USING (account_id, channel_id)
        WHERE s.account_id = $1 AND s.channel_id = $2 AND s.stream_id = $3
    )
"""
# Lo escrito en ese directo, sin quienes la cuenta marcó como bots.
_MESSAGES = """
    messages AS (
        SELECT m.* FROM visited_messages m CROSS JOIN stream s
        WHERE m.account_id = $1 AND m.channel_id = $2
            AND m.timestamp >= s.started_at
            AND m.timestamp < s.last_seen_at + interval '1 minute'
            AND NOT EXISTS (
                SELECT 1 FROM account_people p
                WHERE p.account_id = $1 AND p.user_id = m.user_id AND p.is_bot
            )
    )
"""


class OtherChannelRepository(BaseRepository):
    """Las mismas cifras que las del canal propio, con lo que un moderador puede ver."""

    def __init__(self, db: asyncpg.Pool, account_id: UUID, channel_id: str) -> None:
        super().__init__(db)
        self._account_id = account_id
        self._channel_id = channel_id

    async def get_writers(self) -> list[dict[str, Any]]:
        """Quienes escribieron, con su nombre y roles de la última vez."""
        rows = await self._fetch(
            """
            SELECT w.user_id, w.message_count, l.username, l.display_name,
                l.is_moderator, l.is_vip, l.is_subscriber
            FROM (
                SELECT user_id, count(*)::int AS message_count FROM visited_messages
                WHERE account_id = $1 AND channel_id = $2 GROUP BY user_id
            ) w
            CROSS JOIN LATERAL (
                SELECT * FROM visited_messages m
                WHERE m.account_id = $1 AND m.channel_id = $2
                    AND m.user_id = w.user_id
                ORDER BY m.timestamp DESC LIMIT 1
            ) l
            """,
            self._account_id,
            self._channel_id,
            context_label="quienes escribieron en otro canal",
        )
        return [dict(row) for row in rows]

    async def get_labels(self) -> dict[str, dict[str, Any]]:
        """Los apodos y las marcas de bot que puso la cuenta."""
        rows = await self._fetch(
            """
            SELECT user_id, nickname, is_bot FROM account_people
            WHERE account_id = $1 AND (nickname IS NOT NULL OR is_bot)
            """,
            self._account_id,
            context_label="apodos de la cuenta",
        )
        return {row["user_id"]: dict(row) for row in rows}

    async def has_stream(self, stream_id: str) -> bool:
        row = await self._fetchrow(
            """
            SELECT 1 FROM visited_streams
            WHERE account_id = $1 AND channel_id = $2 AND stream_id = $3
            """,
            self._account_id,
            self._channel_id,
            stream_id,
            context_label="directo de otro canal",
        )
        return row is not None

    async def get_stream_sessions(self, limit: int = 10) -> list[dict[str, Any]]:
        """Los directos que se tuvieron abiertos, del más nuevo al más antiguo."""
        rows = await self._fetch(
            """
            SELECT s.stream_id, s.title, s.category_name, s.started_at,
                s.last_seen_at > now() - interval '3 minutes' AS is_live,
                CASE WHEN s.last_seen_at > now() - interval '3 minutes' THEN NULL
                    ELSE s.last_seen_at END AS ended_at,
                (
                    SELECT max(viewer_count) FROM visited_samples v
                    WHERE v.account_id = s.account_id AND v.stream_id = s.stream_id
                ) AS peak_viewers
            FROM visited_streams s
            WHERE s.account_id = $1 AND s.channel_id = $2
            ORDER BY s.started_at DESC LIMIT $3
            """,
            self._account_id,
            self._channel_id,
            limit,
            context_label="directos de otro canal",
        )
        return [dict(row) for row in rows]

    async def get_overview(self, stream_id: str) -> dict[str, Any] | None:
        """Las cifras del directo, y cuánto de él se escuchó."""
        row = await self._fetchrow(
            f"""
            WITH {_STREAM}, {_MESSAGES}, samples AS (
                SELECT min(v.at) AS seen_from,
                    count(*)::int AS sample_count,
                    (count(*) FILTER (
                        WHERE v.at >= COALESCE(s.cleared_at, '-infinity')
                    ))::int AS heard_minutes,
                    max(v.viewer_count)::int AS peak_viewers,
                    round(avg(v.viewer_count))::int AS avg_viewers
                FROM visited_samples v JOIN stream s USING (stream_id)
                WHERE v.account_id = $1
            ), written AS (
                -- `heard_messages`: los de los minutos escuchados, para el ritmo.
                SELECT count(*)::int AS total_messages,
                    count(v.at)::int AS heard_messages,
                    count(DISTINCT m.user_id)::int AS unique_chatters
                FROM messages m
                CROSS JOIN stream s
                LEFT JOIN visited_samples v ON v.account_id = $1
                    AND v.stream_id = s.stream_id
                    AND v.at = date_trunc('minute', m.timestamp)
                    AND v.at >= COALESCE(s.cleared_at, '-infinity')
            )
            SELECT s.stream_id, s.title, s.category_name, s.started_at, s.is_live,
                GREATEST(n.seen_from, s.started_at) AS seen_from,
                s.last_seen_at AS seen_until,
                CASE WHEN s.cleared_at > s.started_at THEN s.cleared_at END
                    AS cleared_at,
                n.heard_minutes, n.peak_viewers, n.avg_viewers,
                GREATEST(0, floor(
                    extract(epoch FROM (s.last_seen_at - s.started_at)) / 60
                )::int + 1 - n.sample_count) AS missing_minutes,
                w.total_messages, w.heard_messages, w.unique_chatters
            FROM stream s CROSS JOIN samples n CROSS JOIN written w
            """,  # noqa: S608
            self._account_id,
            self._channel_id,
            stream_id,
            context_label="cifras de otro canal",
        )
        return dict(row) if row else None

    async def get_viewer_timeline(self, stream_id: str) -> list[dict[str, Any]]:
        """Un punto por minuto. Los que faltan van sin dato: no se inventan."""
        rows = await self._fetch(
            f"""
            WITH {_STREAM}, samples AS (
                SELECT v.at, v.viewer_count FROM visited_samples v
                JOIN stream USING (stream_id) WHERE v.account_id = $1
            )
            SELECT minute AS recorded_at, v.viewer_count, floor(
                    extract(epoch FROM (
                        GREATEST(minute, s.started_at) - s.started_at
                    )) / 60
                )::int AS stream_minute
            FROM stream s CROSS JOIN generate_series(
                (SELECT min(at) FROM samples), (SELECT max(at) FROM samples),
                interval '1 minute'
            ) AS minute
            LEFT JOIN samples v ON v.at = minute
            ORDER BY minute
            """,  # noqa: S608
            self._account_id,
            self._channel_id,
            stream_id,
            context_label="espectadores de otro canal",
        )
        return [dict(row) for row in rows]

    async def get_chat_activity(
        self, stream_id: str, interval_minutes: int = 5
    ) -> list[dict[str, Any]]:
        """Mensajes por intervalo, y cuántos de sus minutos se escucharon."""
        rows = await self._fetch(
            f"""
            WITH {_STREAM}, {_MESSAGES}, step AS (
                SELECT make_interval(mins => $4) AS width
            ), grid AS (
                SELECT generate_series(started_at, last_seen_at, width) AS bucket_start
                FROM stream CROSS JOIN step
            ), written AS (
                SELECT date_bin(
                        width, LEAST(m.timestamp, s.last_seen_at), s.started_at
                    ) AS bucket_start,
                    count(*)::int AS message_count,
                    count(DISTINCT m.user_id)::int AS unique_chatters
                FROM messages m CROSS JOIN stream s CROSS JOIN step GROUP BY 1
            ), heard AS (
                -- La muestra lleva el minuto en que se tomó, sin sus segundos: con el
                -- final de ese minuto cae en el intervalo que de verdad se escuchó.
                SELECT date_bin(
                        width,
                        LEAST(v.at + interval '59 seconds', s.last_seen_at),
                        s.started_at
                    ) AS bucket_start,
                    count(*)::int AS heard_minutes
                FROM visited_samples v JOIN stream s USING (stream_id) CROSS JOIN step
                WHERE v.account_id = $1
                    AND v.at >= COALESCE(s.cleared_at, '-infinity')
                GROUP BY 1
            )
            SELECT g.bucket_start, g.bucket_start + width AS bucket_end,
                floor(extract(epoch FROM (g.bucket_start - s.started_at)) / 60)::int
                    AS stream_minute,
                COALESCE(w.message_count, 0) AS message_count,
                COALESCE(w.unique_chatters, 0) AS unique_chatters,
                COALESCE(h.heard_minutes, 0) AS heard_minutes
            FROM grid g CROSS JOIN stream s CROSS JOIN step
            LEFT JOIN written w USING (bucket_start)
            LEFT JOIN heard h USING (bucket_start)
            ORDER BY g.bucket_start
            """,  # noqa: S608
            self._account_id,
            self._channel_id,
            stream_id,
            max(1, interval_minutes),
            context_label="actividad de otro canal",
        )
        return [dict(row) for row in rows]

    async def get_top_chatters(
        self, stream_id: str, limit: int = 10
    ) -> list[dict[str, Any]]:
        rows = await self._fetch(
            f"""
            WITH {_STREAM}, {_MESSAGES}
            SELECT m.user_id, p.nickname, count(*)::int AS msg_count,
                (array_agg(m.username ORDER BY m.timestamp DESC))[1] AS username,
                (array_agg(m.display_name ORDER BY m.timestamp DESC))[1]
                    AS display_name
            FROM messages m
            LEFT JOIN account_people p ON p.account_id = $1 AND p.user_id = m.user_id
            GROUP BY m.user_id, p.nickname ORDER BY msg_count DESC, username LIMIT $4
            """,  # noqa: S608
            self._account_id,
            self._channel_id,
            stream_id,
            limit,
            context_label="quienes más escriben en otro canal",
        )
        return [dict(row) for row in rows]

    async def get_session_messages(
        self,
        stream_id: str,
        since: datetime | None = None,
        until: datetime | None = None,
        user_id: str | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> dict[str, Any]:
        """Los mensajes del directo, en orden, con el total de la búsqueda."""
        rows = await self._fetch(
            f"""
            WITH {_STREAM}, {_MESSAGES}
            SELECT m.id::text AS id, m.user_id, m.username, m.display_name, p.nickname,
                m.message, m.timestamp, count(*) OVER ()::int AS total
            FROM messages m
            LEFT JOIN account_people p ON p.account_id = $1 AND p.user_id = m.user_id
            WHERE ($4::timestamptz IS NULL OR m.timestamp >= $4)
                AND ($5::timestamptz IS NULL OR m.timestamp < $5)
                AND ($6::text IS NULL OR m.user_id = $6)
            ORDER BY m.timestamp, m.id LIMIT $7 OFFSET $8
            """,  # noqa: S608
            self._account_id,
            self._channel_id,
            stream_id,
            since,
            until,
            user_id,
            limit,
            offset,
            context_label="mensajes de un directo de otro canal",
        )
        total = rows[0]["total"] if rows else 0
        messages = [
            {key: value for key, value in row.items() if key != "total"} for row in rows
        ]
        return {
            "messages": messages,
            "total": total,
            "has_more": offset + len(messages) < total,
        }

    async def get_message_count_in_range(self, start_time: str, end_time: str) -> int:
        row = await self._fetchrow(
            """
            SELECT count(*)::int AS total FROM visited_messages
            WHERE account_id = $1 AND channel_id = $2
                AND timestamp >= $3 AND timestamp <= $4
            """,
            self._account_id,
            self._channel_id,
            to_utc_datetime(start_time),
            to_utc_datetime(end_time),
            context_label="mensajes de otro canal en un rango",
        )
        return row["total"] if row else 0

    async def get_recent_messages(
        self,
        limit: int,
        user_id: str | None = None,
        search: str | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
        role: str | None = None,
    ) -> list[dict[str, Any]]:
        """Lo último que se escribió, de cualquier directo guardado.

        `role`: "moderator", "vip", "subscriber" o "bot".
        """
        rows = await self._fetch(
            """
            SELECT m.user_id, m.username, m.display_name, p.nickname, m.message,
                m.timestamp
            FROM visited_messages m
            LEFT JOIN account_people p ON p.account_id = $1 AND p.user_id = m.user_id
            WHERE m.account_id = $1 AND m.channel_id = $2
                AND ($4::text IS NULL OR m.user_id = $4)
                AND ($5::text IS NULL OR m.message ILIKE $5 ESCAPE '\\')
                AND ($6::timestamptz IS NULL OR m.timestamp >= $6)
                AND ($7::timestamptz IS NULL OR m.timestamp <= $7)
                AND CASE $8::text
                    WHEN 'moderator' THEN m.is_moderator
                    WHEN 'vip' THEN m.is_vip
                    WHEN 'subscriber' THEN m.is_subscriber
                    WHEN 'bot' THEN COALESCE(p.is_bot, false)
                    ELSE true END
            ORDER BY m.timestamp DESC LIMIT $3
            """,
            self._account_id,
            self._channel_id,
            limit,
            user_id,
            search,
            since,
            until,
            role,
            context_label="últimos mensajes de otro canal",
        )
        return [dict(row) | {"timestamp": to_iso_str(row["timestamp"])} for row in rows]
