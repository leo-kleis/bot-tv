"""Chat de otros canales: lo que se escribió mientras la cuenta los tenía abiertos."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING
from uuid import UUID

import asyncpg

from bot_tv.database.repositories.base import BaseRepository

if TYPE_CHECKING:
    from bot_tv.events import Visit

_MAX_RECENT = 12
MAX_FAVORITES = 50


@dataclass(frozen=True, slots=True)
class VisitedMessage:
    id: UUID
    user_id: str
    username: str
    display_name: str
    message: str
    timestamp: datetime
    is_moderator: bool = False
    is_vip: bool = False
    is_subscriber: bool = False


@dataclass(frozen=True, slots=True)
class VisitedStream:
    """Un directo en curso, como lo describe Twitch."""

    stream_id: str
    title: str
    category_name: str
    started_at: datetime


@dataclass(frozen=True, slots=True)
class VisitedChannel:
    channel_id: str
    login: str
    display_name: str
    role: str
    # None: un favorito cuya última visita ya venció.
    last_visited_at: datetime | None


@dataclass(frozen=True, slots=True)
class VisitPreferences:
    is_saving: bool
    days: int


def _to_channel(row: asyncpg.Record) -> VisitedChannel:
    return VisitedChannel(
        row["channel_id"],
        row["username"],
        row["display_name"],
        row["role"],
        row["last_visited_at"],
    )


class VisitedRepository(BaseRepository):
    """Tablas visited_*, favorite_channels y forgotten_people."""

    async def get_preferences(self, account_id: UUID) -> VisitPreferences:
        row = await self._fetchrow(
            """
            SELECT save_visited_chats, visited_retention_days
            FROM accounts WHERE id = $1
            """,
            account_id,
            context_label="preferencias de otros canales",
        )
        if row is None:
            return VisitPreferences(is_saving=False, days=0)
        return VisitPreferences(
            row["save_visited_chats"], row["visited_retention_days"]
        )

    async def save_preferences(
        self, account_id: UUID, preferences: VisitPreferences
    ) -> None:
        await self._execute(
            """
            UPDATE accounts SET save_visited_chats = $2, visited_retention_days = $3
            WHERE id = $1
            """,
            account_id,
            preferences.is_saving,
            preferences.days,
            context_label="preferencias de otros canales",
        )

    async def save_channel(self, account_id: UUID, visit: Visit) -> None:
        await self._execute(
            """
            INSERT INTO visited_channels
                (account_id, channel_id, username, display_name, role)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (account_id, channel_id) DO UPDATE SET
                username = EXCLUDED.username,
                display_name = EXCLUDED.display_name,
                role = EXCLUDED.role,
                last_visited_at = now()
            """,
            account_id,
            visit.channel_id,
            visit.login,
            visit.display_name,
            visit.role,
            context_label="canal visitado",
        )

    async def get_recent(self, account_id: UUID) -> list[VisitedChannel]:
        rows = await self._fetch(
            """
            SELECT channel_id, username, display_name, role, last_visited_at
            FROM visited_channels v JOIN accounts a ON a.id = v.account_id
            WHERE a.id = $1
                AND v.last_visited_at > COALESCE(a.recent_cleared_at, '-infinity')
            ORDER BY last_visited_at DESC LIMIT $2
            """,
            account_id,
            _MAX_RECENT,
            context_label="últimos canales visitados",
        )
        return [_to_channel(row) for row in rows]

    async def clear_recent(self, account_id: UUID) -> None:
        """Vacía la lista. Lo que se guardó de esos canales sigue hasta vencer."""
        await self._execute(
            "UPDATE accounts SET recent_cleared_at = now() WHERE id = $1",
            account_id,
            context_label="limpiar los últimos canales",
        )

    async def get_favorites(self, account_id: UUID) -> list[VisitedChannel]:
        """Con el rol y la fecha de la última visita, si no venció."""
        rows = await self._fetch(
            """
            SELECT f.channel_id, f.username, f.display_name,
                COALESCE(v.role, 'none') AS role, v.last_visited_at
            FROM favorite_channels f
            LEFT JOIN visited_channels v USING (account_id, channel_id)
            WHERE f.account_id = $1 ORDER BY lower(f.display_name)
            """,
            account_id,
            context_label="canales favoritos",
        )
        return [_to_channel(row) for row in rows]

    async def add_favorite(
        self, account_id: UUID, channel_id: str, login: str, display_name: str
    ) -> bool:
        """Falso si ya tiene el máximo."""
        added = await self._fetchrow(
            """
            INSERT INTO favorite_channels
                (account_id, channel_id, username, display_name)
            SELECT $1, $2, $3, $4 WHERE (
                SELECT count(*) FROM favorite_channels
                WHERE account_id = $1 AND channel_id <> $2
            ) < $5
            ON CONFLICT (account_id, channel_id) DO UPDATE SET
                username = EXCLUDED.username, display_name = EXCLUDED.display_name
            RETURNING channel_id
            """,
            account_id,
            channel_id,
            login,
            display_name,
            MAX_FAVORITES,
            context_label="agregar favorito",
        )
        return added is not None

    async def remove_favorite(self, account_id: UUID, channel_id: str) -> str | None:
        """Su nombre de usuario; None si no estaba."""
        row = await self._fetchrow(
            """
            DELETE FROM favorite_channels WHERE account_id = $1 AND channel_id = $2
            RETURNING username
            """,
            account_id,
            channel_id,
            context_label="quitar favorito",
        )
        return row["username"] if row else None

    async def save_messages(
        self, account_id: UUID, visit: Visit, messages: Sequence[VisitedMessage]
    ) -> None:
        """Agrega varios de una vez. Los de alguien que pidió no quedar, no.

        El canal sigue abierto: cuenta como recién visitado, y si ya se había borrado
        por antiguo, vuelve. Con la cuenta borrada entretanto, no guarda nada.
        """
        await self._execute(
            """
            WITH channel AS (
                INSERT INTO visited_channels
                    (account_id, channel_id, username, display_name, role)
                SELECT id, $2, $9, $10, $11 FROM accounts WHERE id = $1
                ON CONFLICT (account_id, channel_id)
                    DO UPDATE SET last_visited_at = now()
                RETURNING account_id, channel_id
            )
            INSERT INTO visited_messages (
                account_id, channel_id, id, user_id, username, display_name, message,
                timestamp, is_moderator, is_vip, is_subscriber
            )
            SELECT channel.*, m.* FROM channel, unnest(
                $3::uuid[], $4::text[], $5::text[], $6::text[], $7::text[],
                $8::timestamptz[], $12::boolean[], $13::boolean[], $14::boolean[]
            ) AS m(
                id, user_id, username, display_name, message, timestamp,
                is_moderator, is_vip, is_subscriber
            )
            WHERE NOT EXISTS (
                SELECT 1 FROM forgotten_people f
                WHERE f.account_id = $1 AND f.user_id = m.user_id
            )
            ON CONFLICT (account_id, id) DO NOTHING
            """,
            account_id,
            visit.channel_id,
            [m.id for m in messages],
            [m.user_id for m in messages],
            [m.username for m in messages],
            [m.display_name for m in messages],
            [m.message for m in messages],
            [m.timestamp for m in messages],
            visit.login,
            visit.display_name,
            visit.role,
            [m.is_moderator for m in messages],
            [m.is_vip for m in messages],
            [m.is_subscriber for m in messages],
            context_label="mensajes de otro canal",
        )

    async def save_sample(
        self, account_id: UUID, visit: Visit, stream: VisitedStream, viewers: int
    ) -> None:
        """Un minuto del directo. Repetido en el mismo minuto, no cuenta dos veces."""
        await self._execute(
            """
            WITH channel AS (
                INSERT INTO visited_channels
                    (account_id, channel_id, username, display_name, role)
                SELECT id, $2, $3, $4, $5 FROM accounts WHERE id = $1
                ON CONFLICT (account_id, channel_id)
                    DO UPDATE SET last_visited_at = now()
                RETURNING account_id, channel_id
            ), stream AS (
                INSERT INTO visited_streams (
                    account_id, channel_id, stream_id, title, category_name,
                    started_at, last_seen_at
                )
                SELECT channel.*, $6, $7, $8, $9, now() FROM channel
                ON CONFLICT (account_id, stream_id) DO UPDATE SET
                    title = EXCLUDED.title,
                    category_name = EXCLUDED.category_name,
                    last_seen_at = EXCLUDED.last_seen_at
                RETURNING account_id, stream_id
            )
            INSERT INTO visited_samples (account_id, stream_id, at, viewer_count)
            SELECT stream.*, date_trunc('minute', now()), $10 FROM stream
            ON CONFLICT (account_id, stream_id, at)
                DO UPDATE SET viewer_count = EXCLUDED.viewer_count
            """,
            account_id,
            visit.channel_id,
            visit.login,
            visit.display_name,
            visit.role,
            stream.stream_id,
            stream.title,
            stream.category_name,
            stream.started_at,
            viewers,
            context_label="muestra de otro canal",
        )

    async def get_messages(
        self,
        account_id: UUID,
        channel_id: str,
        user_id: str,
        before: datetime | None,
        limit: int,
    ) -> list[VisitedMessage]:
        """Lo que escribió una persona en ese canal, del más nuevo al más antiguo."""
        rows = await self._fetch(
            """
            SELECT id, user_id, username, display_name, message, timestamp
            FROM visited_messages
            WHERE account_id = $1 AND channel_id = $2 AND user_id = $3
                AND ($4::timestamptz IS NULL OR timestamp < $4)
            ORDER BY timestamp DESC LIMIT $5
            """,
            account_id,
            channel_id,
            user_id,
            before,
            limit,
            context_label="historial en otro canal",
        )
        return [VisitedMessage(**dict(row)) for row in rows]

    async def delete_message(self, account_id: UUID, message_id: UUID) -> None:
        await self._execute(
            "DELETE FROM visited_messages WHERE account_id = $1 AND id = $2",
            account_id,
            message_id,
            context_label="mensaje borrado en otro canal",
        )

    async def delete_from_channel(
        self, account_id: UUID, channel_id: str, user_id: str | None
    ) -> None:
        """Lo de una persona en un canal, o todo lo del canal.

        Si es todo, queda la fecha: sin ella, un directo ya escuchado parecería mudo.
        """
        await self._execute(
            """
            WITH cleared AS (
                UPDATE visited_channels SET cleared_at = now()
                WHERE account_id = $1 AND channel_id = $2 AND $3::text IS NULL
            )
            DELETE FROM visited_messages WHERE account_id = $1 AND channel_id = $2
                AND ($3::text IS NULL OR user_id = $3)
            """,
            account_id,
            channel_id,
            user_id,
            context_label="mensajes borrados en otro canal",
        )

    async def purge(self) -> None:
        """Borra lo que cumplió el plazo que eligió cada cuenta."""

        async def _purge(conn: asyncpg.Connection) -> None:
            for table, column in (
                ("visited_messages", "timestamp"),
                ("visited_streams", "started_at"),
                ("visited_channels", "last_visited_at"),
            ):
                # Los nombres son los de arriba, no un dato de afuera.
                query = f"""
                    DELETE FROM {table} v USING accounts a
                    WHERE a.id = v.account_id AND v.{column}
                        < now() - a.visited_retention_days * interval '1 day'
                """  # noqa: S608
                await conn.execute(query)

        await self._with_transaction(_purge, "borrar lo vencido de otros canales")

    # ── Personas que pidieron no quedar ────────────────────────────────────

    async def get_forgotten(self, account_id: UUID) -> list[tuple[str, datetime]]:
        rows = await self._fetch(
            """
            SELECT user_id, created_at FROM forgotten_people
            WHERE account_id = $1 ORDER BY created_at DESC
            """,
            account_id,
            context_label="personas olvidadas",
        )
        return [(row["user_id"], row["created_at"]) for row in rows]

    async def forget(self, account_id: UUID, user_id: str, username: str) -> None:
        """Borra lo que escribió, en el canal propio y en otros, y no lo guarda más."""

        async def _forget(conn: asyncpg.Connection) -> None:
            await conn.execute(
                """
                INSERT INTO forgotten_people (account_id, user_id) VALUES ($1, $2)
                ON CONFLICT DO NOTHING
                """,
                account_id,
                user_id,
            )
            await conn.execute(
                "DELETE FROM visited_messages WHERE account_id = $1 AND user_id = $2",
                account_id,
                user_id,
            )
            await conn.execute(
                """
                DELETE FROM chat_history WHERE user_id = $2 AND channel_id IN (
                    SELECT channel_id FROM account_channels WHERE account_id = $1
                )
                """,
                account_id,
                user_id,
            )
            # Con quién apoyó el canal se queda la cifra, no el mensaje.
            await conn.execute(
                """
                UPDATE stream_events
                SET event_data = event_data - '{message,user_input}'::text[]
                WHERE (event_data @> jsonb_build_object('user_id', $2::text)
                        -- Los de antes solo dicen el nombre.
                        OR event_data @> jsonb_build_object('user_name', $3::text))
                    AND channel_id IN (
                        SELECT channel_id FROM account_channels WHERE account_id = $1
                    )
                """,
                account_id,
                user_id,
                username,
            )
            await conn.execute(
                """
                UPDATE account_people SET nickname = NULL
                WHERE account_id = $1 AND user_id = $2
                """,
                account_id,
                user_id,
            )

        await self._with_transaction(_forget, "olvidar a una persona")

    async def remember(self, account_id: UUID, user_id: str) -> bool:
        """Se puede volver a guardar lo que escriba. Lo borrado no vuelve."""
        row = await self._fetchrow(
            """
            DELETE FROM forgotten_people WHERE account_id = $1 AND user_id = $2
            RETURNING user_id
            """,
            account_id,
            user_id,
            context_label="volver a guardar a una persona",
        )
        return row is not None
