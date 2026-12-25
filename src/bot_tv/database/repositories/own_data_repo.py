"""Todo lo de una cuenta: leerlo para que se lo lleve, y borrarlo."""

from __future__ import annotations

from collections.abc import AsyncGenerator, Iterator
from dataclasses import dataclass
from enum import StrEnum
from typing import Any
from uuid import UUID

import asyncpg

from bot_tv.database.repositories.base import BaseRepository

_PAGE_ROWS = 2000


class _Scope(StrEnum):
    """De qué dependen las filas de una lista."""

    ACCOUNT = "account"
    CHANNEL = "channel"


@dataclass(frozen=True, slots=True)
class _Listing:
    """Una lista de la exportación. `$1` es la cuenta o el canal."""

    file: str
    scope: _Scope
    columns: str
    source: str
    # Orden, sin repetidos: la página siguiente empieza después de la última fila.
    keys: tuple[str, ...]


# Sin claves, tokens ni huellas. Lo que se agregue a la base sobre una cuenta va aquí y
# en `delete`: check_export_delete.py falla si falta una tabla.
_LISTINGS = (
    _Listing(
        "cuenta/canales",
        _Scope.ACCOUNT,
        "channel_id, is_current, linked_at",
        "account_channels WHERE account_id = $1",
        ("channel_id",),
    ),
    _Listing(
        "cuenta/twitch",
        _Scope.ACCOUNT,
        "user_id, username, role, scopes, connected_at",
        "tokens WHERE account_id = $1",
        ("user_id",),
    ),
    _Listing(
        "cuenta/dispositivos",
        _Scope.ACCOUNT,
        "id, name, first_seen_at, last_seen_at",
        "account_devices WHERE account_id = $1",
        ("id",),
    ),
    _Listing(
        "cuenta/sesiones",
        _Scope.ACCOUNT,
        "id, device_id, method, address, created_at, last_seen_at, expires_at",
        "account_sessions WHERE account_id = $1",
        ("id",),
    ),
    _Listing(
        "cuenta/llaves",
        _Scope.ACCOUNT,
        "id, name, rp_id, created_at, last_used_at",
        "account_passkeys WHERE account_id = $1",
        ("id",),
    ),
    _Listing(
        "cuenta/claves-de-servicios",
        _Scope.ACCOUNT,
        "name, updated_at",
        "account_secrets WHERE account_id = $1",
        ("name",),
    ),
    _Listing(
        "cuenta/enlaces-enviados",
        _Scope.ACCOUNT,
        "id, kind, email, created_at, expires_at, used_at",
        "one_time_links WHERE account_id = $1",
        ("id",),
    ),
    _Listing(
        "cuenta/uso-del-agente",
        _Scope.ACCOUNT,
        "id, model, type, to_timestamp(timestamp) AS at",
        "api_consumption_log WHERE account_id = $1",
        ("id",),
    ),
    _Listing(
        "personas",
        _Scope.ACCOUNT,
        "user_id, username, display_name, p.nickname, p.is_bot",
        "account_people p JOIN users USING (user_id) WHERE account_id = $1",
        ("user_id",),
    ),
    _Listing(
        "personas-olvidadas",
        _Scope.ACCOUNT,
        "user_id, created_at",
        "forgotten_people WHERE account_id = $1",
        ("user_id",),
    ),
    _Listing(
        "otros-canales/visitados",
        _Scope.ACCOUNT,
        "channel_id, username, display_name, role, last_visited_at, cleared_at",
        "visited_channels WHERE account_id = $1",
        ("channel_id",),
    ),
    _Listing(
        "otros-canales/favoritos",
        _Scope.ACCOUNT,
        "channel_id, username, display_name, created_at",
        "favorite_channels WHERE account_id = $1",
        ("channel_id",),
    ),
    _Listing(
        "otros-canales/mensajes",
        _Scope.ACCOUNT,
        "timestamp, id, channel_id, user_id, username, display_name, message, "
        "is_moderator, is_vip, is_subscriber",
        "visited_messages WHERE account_id = $1",
        ("timestamp", "id"),
    ),
    _Listing(
        "otros-canales/directos",
        _Scope.ACCOUNT,
        "started_at, stream_id, channel_id, title, category_name, last_seen_at",
        "visited_streams WHERE account_id = $1",
        ("started_at", "stream_id"),
    ),
    _Listing(
        "otros-canales/espectadores",
        _Scope.ACCOUNT,
        "at, stream_id, viewer_count",
        "visited_samples WHERE account_id = $1",
        ("at", "stream_id"),
    ),
    _Listing(
        "canal/chat",
        _Scope.CHANNEL,
        "timestamp, id, channel_id, stream_id, user_id, username, message",
        "chat_history JOIN users USING (user_id) WHERE channel_id = $1",
        ("timestamp", "id"),
    ),
    _Listing(
        "canal/comunidad",
        _Scope.CHANNEL,
        "user_id, channel_id, username, followed_at, unfollowed_at, is_moderator, "
        "is_vip, is_subscriber, sub_tier, gifter_id",
        "channel_users JOIN users USING (user_id) WHERE channel_id = $1",
        ("user_id",),
    ),
    _Listing(
        "canal/directos",
        _Scope.CHANNEL,
        "stream_id, channel_id, title, category_name, is_live, started_at, ended_at, "
        "last_seen_at, peak_viewers, close_reason",
        "stream_sessions WHERE channel_id = $1",
        ("stream_id",),
    ),
    _Listing(
        "canal/espectadores",
        _Scope.CHANNEL,
        "id, stream_id, channel_id, viewer_count, recorded_at",
        "viewer_snapshots WHERE channel_id = $1",
        ("id",),
    ),
    _Listing(
        "canal/eventos",
        _Scope.CHANNEL,
        "id, stream_id, channel_id, event_type, event_data, timestamp",
        "stream_events WHERE channel_id = $1",
        ("id",),
    ),
)

# Cuelgan del canal y no de la cuenta: no se van solas con ella.
_CHANNEL_TABLES = (
    "viewer_snapshots",
    "stream_events",
    "stream_sessions",
    "chat_history",
    "channel_users",
)

# Donde hubo datos sin cuenta, de una versión anterior.
_LEGACY_TABLES = ("users", "tokens", "api_consumption_log", "app_settings")

type Page = list[dict[str, Any]]


class OwnDataRepository(BaseRepository):
    """Lee y borra lo que guarda la app sobre una cuenta, en todas sus tablas."""

    async def get_account(self, account_id: UUID) -> dict[str, Any]:
        """Los datos de la cuenta, sin su contraseña ni su clave de la auditoría."""
        row = await self._fetchrow(
            """
            SELECT number, email, email_verified_at, name, is_owner, status,
                password_changed_at, only_strong_sign_in, code_on_new_device,
                privacy_version, privacy_accepted_at, text_size, hide_bots,
                agent_model, save_visited_chats, visited_retention_days,
                recent_cleared_at, created_at
            FROM accounts WHERE id = $1
            """,
            account_id,
            context_label="cuenta por exportar",
        )
        return dict(row) if row else {}

    def read_lists(
        self, account_id: UUID
    ) -> Iterator[tuple[str, AsyncGenerator[Page]]]:
        """El nombre de cada lista y sus páginas."""
        return ((item.file, self._read_list(item, account_id)) for item in _LISTINGS)

    async def _read_list(
        self, listing: _Listing, account_id: UUID
    ) -> AsyncGenerator[Page]:
        owners: list[UUID | str] = [account_id]
        if listing.scope is _Scope.CHANNEL:
            owners = [*await self._get_channels(account_id)]
        for owner in owners:
            async for page in self._read(listing, owner):
                yield page

    async def _read(self, listing: _Listing, owner: UUID | str) -> AsyncGenerator[Page]:
        # De a páginas y no con un cursor: quien descarga lento no retiene una
        # conexión, y un corte solo repite la página.
        after: tuple[Any, ...] | None = None
        keys = ", ".join(listing.keys)
        while True:
            marks = ", ".join(f"${n}" for n in range(3, 3 + len(listing.keys)))
            # Todo lo que se arma aquí sale de `_LISTINGS`, no de afuera.
            query = f"""
                SELECT {listing.columns} FROM {listing.source}
                {f"AND ({keys}) > ({marks})" if after else ""}
                ORDER BY {keys} LIMIT $2
            """  # noqa: S608
            rows = await self._fetch(
                query, owner, _PAGE_ROWS, *(after or ()), context_label=listing.file
            )
            if rows:
                yield [dict(row) for row in rows]
            if len(rows) < _PAGE_ROWS:
                return
            after = tuple(rows[-1][key] for key in listing.keys)

    async def _get_channels(self, account_id: UUID) -> list[str]:
        """También los anteriores: sus datos siguen siendo de la cuenta."""
        rows = await self._fetch(
            "SELECT channel_id FROM account_channels WHERE account_id = $1",
            account_id,
            context_label="canales de la cuenta",
        )
        return [row["channel_id"] for row in rows]

    async def has_other_accounts(self, account_id: UUID) -> bool:
        row = await self._fetchrow(
            "SELECT 1 FROM accounts WHERE id <> $1 LIMIT 1",
            account_id,
            context_label="otras cuentas",
        )
        return row is not None

    async def delete(self, account_id: UUID) -> None:
        """Borra todo, o nada si algo falla. Su bot ya tiene que estar detenido."""

        async def _delete(conn: asyncpg.Connection) -> None:
            account = await conn.fetchrow(
                "SELECT number, email FROM accounts WHERE id = $1 FOR UPDATE",
                account_id,
            )
            if account is None:
                return
            channels = await conn.fetchval(
                """
                SELECT coalesce(array_agg(channel_id), '{}')
                FROM account_channels WHERE account_id = $1
                """,
                account_id,
            )
            people = await conn.fetchval(
                """
                SELECT coalesce(array_agg(user_id), '{}') FROM (
                    SELECT user_id FROM account_people WHERE account_id = $1
                    UNION SELECT user_id FROM channel_users
                        WHERE channel_id = ANY($2::text[])
                    UNION SELECT user_id FROM chat_history
                        WHERE channel_id = ANY($2::text[])
                ) known
                """,
                account_id,
                channels,
            )
            for table in _CHANNEL_TABLES:
                # Los nombres son una constante de este módulo.
                await conn.execute(
                    f"DELETE FROM {table} WHERE channel_id = ANY($1::text[])",  # noqa: S608
                    channels,
                )
            # Lo demás se va con la cuenta. Las alertas y la invitación con que entró
            # no dependen de ella.
            await conn.execute("DELETE FROM accounts WHERE id = $1", account_id)
            await conn.execute(
                "DELETE FROM alerts WHERE account_number = $1", account["number"]
            )
            await conn.execute(
                "DELETE FROM one_time_links WHERE email = $1", account["email"]
            )
            if not await conn.fetchval("SELECT EXISTS (SELECT 1 FROM accounts)"):
                # Nadie más usa este servidor: tampoco queda lo de antes de las cuentas.
                for table in (*_CHANNEL_TABLES, *_LEGACY_TABLES):
                    await conn.execute(f"DELETE FROM {table}")  # noqa: S608
                return
            # Personas que solo conocía esta cuenta.
            await conn.execute(
                """
                DELETE FROM users u WHERE u.user_id = ANY($1::text[])
                    AND NOT EXISTS (
                        SELECT 1 FROM account_people p WHERE p.user_id = u.user_id)
                    AND NOT EXISTS (
                        SELECT 1 FROM channel_users c WHERE c.user_id = u.user_id)
                    AND NOT EXISTS (
                        SELECT 1 FROM chat_history h WHERE h.user_id = u.user_id)
                """,
                people,
            )

        await self._with_transaction(_delete, "borrar la cuenta")
