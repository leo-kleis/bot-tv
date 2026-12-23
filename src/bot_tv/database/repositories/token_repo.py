from __future__ import annotations

import logging
from collections.abc import Collection

import asyncpg
from cryptography.fernet import InvalidToken

from bot_tv.auth.accounts import (
    Account,
    AccountCredentials,
    AccountRole,
    AccountRoleConflictError,
    SessionExpiredError,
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

    async def save_account(self, account: Account, token: str, refresh: str) -> None:
        """Conecta una cuenta en su rol y reemplaza a la que lo tuviera."""
        sealed_token = _seal(account.user_id, "token", token)
        sealed_refresh = _seal(account.user_id, "refresh", refresh)

        async def _save(conn: asyncpg.Connection) -> None:
            # Dos conexiones a la vez no deben pisarse; leer sigue permitido.
            await conn.execute("LOCK TABLE tokens IN SHARE ROW EXCLUSIVE MODE")
            current_role = await conn.fetchval(
                "SELECT role FROM tokens WHERE user_id = $1", account.user_id
            )
            if current_role is not None and current_role != account.role:
                raise AccountRoleConflictError(
                    account.username, AccountRole(current_role)
                )
            await conn.execute(
                "DELETE FROM tokens WHERE role = $1 AND user_id <> $2",
                account.role,
                account.user_id,
            )
            await conn.execute(
                """
                INSERT INTO tokens
                    (user_id, username, token, refresh, role, scopes, connected_at)
                VALUES ($1, $2, $3, $4, $5, $6, now())
                ON CONFLICT (user_id) DO UPDATE SET
                    username = EXCLUDED.username,
                    token = EXCLUDED.token,
                    refresh = EXCLUDED.refresh,
                    role = EXCLUDED.role,
                    scopes = EXCLUDED.scopes,
                    connected_at = EXCLUDED.connected_at
                """,
                account.user_id,
                account.username,
                sealed_token,
                sealed_refresh,
                account.role,
                sorted(account.scopes),
            )

        await self._with_transaction(_save, "guardar cuenta")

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
        self, user_id: str, token: str, refresh: str, scopes: Collection[str]
    ) -> None:
        """Guarda la renovación que hizo Twitch de los tokens de una cuenta."""
        await self._execute(
            """
            UPDATE tokens SET token = $2, refresh = $3, scopes = $4
            WHERE user_id = $1 AND role IS NOT NULL
            """,
            user_id,
            _seal(user_id, "token", token),
            _seal(user_id, "refresh", refresh),
            sorted(scopes),
            context_label="guardar tokens renovados",
        )

    async def get_accounts(self) -> dict[AccountRole, Account]:
        """Cuentas conectadas, por rol, sin leer sus tokens."""
        rows = await self._fetch(
            """
            SELECT user_id, username, role, scopes, connected_at
            FROM tokens WHERE role IS NOT NULL
            """,
            context_label="cuentas conectadas",
        )
        accounts = [_to_account(row) for row in rows]
        return {account.role: account for account in accounts}

    async def get_credentials(self, role: AccountRole) -> AccountCredentials | None:
        """Cuenta de un rol con sus tokens; None si no hay.

        Si no se pueden descifrar no sirven: falla como una sesión vencida.
        """
        row = await self._fetchrow(
            """
            SELECT user_id, username, role, scopes, connected_at, token, refresh
            FROM tokens WHERE role = $1
            """,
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

    async def delete_account(self, role: AccountRole) -> None:
        """Olvida la cuenta de un rol y sus tokens."""
        await self._execute(
            "DELETE FROM tokens WHERE role = $1",
            role,
            context_label="borrar cuenta",
        )
