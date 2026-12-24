from __future__ import annotations

import logging
from collections.abc import Collection
from uuid import UUID

import asyncpg
from cryptography.fernet import InvalidToken

from bot_tv.auth.accounts import (
    Account,
    AccountCredentials,
    AccountRole,
    AccountRoleConflictError,
    SessionExpiredError,
    TwitchAccountTakenError,
)
from bot_tv.config import SealError, get_vault
from bot_tv.config.vault import is_sealed
from bot_tv.database.repositories.base import BaseRepository
from bot_tv.utils.security import decrypt_legacy

LOGGER = logging.getLogger(__name__)

_SEAL_PURPOSE = "twitch-token"


def _seal(user_id: str, field: str, value: str) -> str:
    return get_vault().seal(_SEAL_PURPOSE, (user_id, field), value)


def _unseal(user_id: str, field: str, value: str) -> str:
    return get_vault().unseal(_SEAL_PURPOSE, (user_id, field), value)


def _to_account(row: asyncpg.Record) -> Account:
    return Account(
        role=AccountRole(row["role"]),
        user_id=row["user_id"],
        username=row["username"],
        scopes=frozenset(row["scopes"]),
        connected_at=row["connected_at"],
    )


class TokenRepository(BaseRepository):
    """Cuentas de Twitch conectadas (tabla tokens). Los tokens se guardan cifrados."""

    async def save_account(
        self, account_id: UUID, account: Account, token: str, refresh: str
    ) -> None:
        """Vincula una cuenta de Twitch y reemplaza a la que tuviera ese rol.

        Con la del streamer, su canal y los datos de ese canal quedan en la cuenta.
        """
        sealed_token = _seal(account.user_id, "token", token)
        sealed_refresh = _seal(account.user_id, "refresh", refresh)

        async def _save(conn: asyncpg.Connection) -> None:
            # Dos conexiones a la vez no deben pisarse; leer sigue permitido.
            await conn.execute("LOCK TABLE tokens IN SHARE ROW EXCLUSIVE MODE")
            current = await conn.fetchrow(
                "SELECT role, account_id FROM tokens WHERE user_id = $1",
                account.user_id,
            )
            # Sin cuenta: se conectó antes de que existieran las cuentas de la app.
            if current and current["account_id"] not in (None, account_id):
                raise TwitchAccountTakenError
            if current and current["role"] not in (None, account.role):
                raise AccountRoleConflictError(
                    account.username, AccountRole(current["role"])
                )
            if account.role is AccountRole.BROADCASTER:
                await _claim_channel(conn, account_id, account.user_id)
            await conn.execute(
                """
                DELETE FROM tokens
                WHERE account_id = $1 AND role = $2 AND user_id <> $3
                """,
                account_id,
                account.role,
                account.user_id,
            )
            await conn.execute(
                """
                INSERT INTO tokens (
                    user_id, username, token, refresh, role, scopes, account_id,
                    connected_at
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, now())
                ON CONFLICT (user_id) DO UPDATE SET
                    username = EXCLUDED.username,
                    token = EXCLUDED.token,
                    refresh = EXCLUDED.refresh,
                    role = EXCLUDED.role,
                    scopes = EXCLUDED.scopes,
                    account_id = EXCLUDED.account_id,
                    connected_at = EXCLUDED.connected_at
                """,
                account.user_id,
                account.username,
                sealed_token,
                sealed_refresh,
                account.role,
                sorted(account.scopes),
                account_id,
            )

        await self._with_transaction(_save, "guardar cuenta")

    async def adopt_legacy_accounts(self, account_id: UUID) -> None:
        """Pasa a una cuenta lo que se conectó antes de que existieran las cuentas."""

        async def _adopt(conn: asyncpg.Connection) -> None:
            adopted = await conn.fetch(
                """
                UPDATE tokens SET account_id = $1
                WHERE account_id IS NULL AND role IS NOT NULL RETURNING user_id, role
                """,
                account_id,
            )
            for row in adopted:
                if row["role"] == AccountRole.BROADCASTER:
                    await _claim_channel(conn, account_id, row["user_id"])

        await self._with_transaction(_adopt, "cuentas de antes")

    async def convert_legacy_tokens(self) -> None:
        """Pasa a la clave maestra lo que cifró una versión anterior de la app.

        Lo que no se pueda abrir queda igual: la cuenta aparece con la sesión vencida.
        """
        rows = await self._fetch(
            "SELECT user_id, token, refresh FROM tokens",
            context_label="tokens por convertir",
        )
        for row in rows:
            if is_sealed(row["token"]) and is_sealed(row["refresh"]):
                continue
            try:
                token = decrypt_legacy(row["token"])
                refresh = decrypt_legacy(row["refresh"])
            except InvalidToken:
                LOGGER.warning("No se pudo convertir la sesión de una cuenta.")
                continue
            await self._execute(
                "UPDATE tokens SET token = $2, refresh = $3 WHERE user_id = $1",
                row["user_id"],
                _seal(row["user_id"], "token", token),
                _seal(row["user_id"], "refresh", refresh),
                context_label="convertir tokens",
            )

    async def update_tokens(
        self,
        account_id: UUID,
        user_id: str,
        token: str,
        refresh: str,
        scopes: Collection[str],
    ) -> None:
        """Guarda la renovación que hizo Twitch de los tokens de una cuenta."""
        await self._execute(
            """
            UPDATE tokens SET token = $2, refresh = $3, scopes = $4
            WHERE user_id = $1 AND account_id = $5 AND role IS NOT NULL
            """,
            user_id,
            _seal(user_id, "token", token),
            _seal(user_id, "refresh", refresh),
            sorted(scopes),
            account_id,
            context_label="guardar tokens renovados",
        )

    async def get_accounts(self, account_id: UUID) -> dict[AccountRole, Account]:
        """Cuentas de Twitch vinculadas, por rol, sin leer sus tokens."""
        rows = await self._fetch(
            """
            SELECT user_id, username, role, scopes, connected_at
            FROM tokens WHERE account_id = $1 AND role IS NOT NULL
            """,
            account_id,
            context_label="cuentas conectadas",
        )
        accounts = [_to_account(row) for row in rows]
        return {account.role: account for account in accounts}

    async def get_credentials(
        self, account_id: UUID, role: AccountRole
    ) -> AccountCredentials | None:
        """Cuenta de un rol con sus tokens; None si no hay.

        Si no se pueden descifrar no sirven: falla como una sesión vencida.
        """
        row = await self._fetchrow(
            """
            SELECT user_id, username, role, scopes, connected_at, token, refresh
            FROM tokens WHERE account_id = $1 AND role = $2
            """,
            account_id,
            role,
            context_label="tokens de una cuenta",
        )
        if row is None:
            return None
        try:
            token = _unseal(row["user_id"], "token", row["token"])
            refresh = _unseal(row["user_id"], "refresh", row["refresh"])
        except SealError:
            LOGGER.error(
                "Los tokens de %s no se pueden abrir con la clave maestra de este "
                "servidor. Hay que conectar la cuenta de nuevo.",
                row["username"],
            )
            raise SessionExpiredError(role) from None
        return AccountCredentials(_to_account(row), token, refresh)

    async def delete_account(self, account_id: UUID, role: AccountRole) -> None:
        """Olvida la cuenta de un rol y sus tokens. Los datos del canal se conservan."""
        await self._execute(
            """
            WITH gone AS (
                DELETE FROM tokens WHERE account_id = $1 AND role = $2 RETURNING user_id
            )
            UPDATE account_channels SET is_current = false
            WHERE account_id = $1 AND channel_id IN (SELECT user_id FROM gone)
            """,
            account_id,
            role,
            context_label="borrar cuenta",
        )


async def _claim_channel(
    conn: asyncpg.Connection, account_id: UUID, channel_id: str
) -> None:
    """El canal que se muestra pasa a ser este. Falla si es de otra cuenta."""
    owner = await conn.fetchval(
        "SELECT account_id FROM account_channels WHERE channel_id = $1", channel_id
    )
    if owner not in (None, account_id):
        raise TwitchAccountTakenError
    await conn.execute(
        """
        UPDATE account_channels SET is_current = false
        WHERE account_id = $1 AND channel_id <> $2
        """,
        account_id,
        channel_id,
    )
    await conn.execute(
        """
        INSERT INTO account_channels (channel_id, account_id) VALUES ($1, $2)
        ON CONFLICT (channel_id) DO UPDATE SET is_current = true, linked_at = now()
        """,
        channel_id,
        account_id,
    )
