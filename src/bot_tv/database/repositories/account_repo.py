"""Cuentas de la app y los enlaces de un solo uso que las crean o recuperan."""

from __future__ import annotations

import base64
import os
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from uuid import UUID, uuid4

import asyncpg

from bot_tv.accounts.keys import KeyKind
from bot_tv.accounts.models import AppAccount
from bot_tv.config import get_vault
from bot_tv.database.repositories.base import BaseRepository

_AUDIT_KEY_PURPOSE = "account-audit-key"
_AUDIT_KEY_BYTES = 32
MAX_CODE_ATTEMPTS = 5
_PROTECTIONS = frozenset({"only_strong_sign_in", "code_on_new_device"})
# Todo lo que permite entrar, además de la contraseña.
_WAYS_IN = ("account_sessions", "account_devices", "account_passkeys", "tokens")


@dataclass(frozen=True, slots=True)
class SignInCandidate:
    """La cuenta que calza con lo escrito, y si este navegador ya entró a ella."""

    account: AppAccount
    password_hash: str | None = field(repr=False)
    device_id: UUID | None


@dataclass(frozen=True, slots=True)
class Preferences:
    """Cómo ve la app una cuenta, en cualquier navegador."""

    # Vacío si nunca lo cambió.
    text_size: float | None
    hide_bots: bool


@dataclass(frozen=True, slots=True)
class Link:
    account_id: UUID | None
    email: str | None
    expires_at: datetime


def to_account(row: asyncpg.Record) -> AppAccount:
    """Cuenta a partir de una fila con todas las columnas de `accounts`."""
    sealed = row["audit_key"]
    key = get_vault().unseal(_AUDIT_KEY_PURPOSE, (str(row["id"]),), sealed)
    return AppAccount(
        id=row["id"],
        number=row["number"],
        email=row["email"],
        name=row["name"],
        is_owner=row["is_owner"],
        is_active=row["status"] == "active",
        is_email_verified=row["email_verified_at"] is not None,
        only_strong_sign_in=row["only_strong_sign_in"],
        code_on_new_device=row["code_on_new_device"],
        password_changed_at=row["password_changed_at"],
        audit_key=base64.b64decode(key),
    )


class AccountRepository(BaseRepository):
    """Tablas accounts y one_time_links."""

    async def find_for_sign_in(
        self, identifier: str, browser: bytes | None
    ) -> SignInCandidate | None:
        """Busca por correo o por usuario de Twitch, en una sola consulta.

        Un usuario de Twitch no lleva "@", así que nunca se confunde con un correo.
        """
        row = await self._fetchrow(
            """
            SELECT a.*, d.id AS device_id
            FROM accounts a
            LEFT JOIN account_devices d ON d.account_id = a.id
                AND d.secret_hash = sha256($2::bytea || convert_to(a.id::text, 'UTF8'))
            WHERE a.email = lower($1) OR a.id = (
                SELECT min(t.account_id::text)::uuid FROM tokens t
                WHERE t.role IS NOT NULL AND lower(t.username) = lower($1)
                -- Si un nombre viejo calza con dos cuentas, no se adivina.
                HAVING count(DISTINCT t.account_id) = 1
            )
            """,
            identifier,
            browser or b"",
            context_label="cuenta que entra",
        )
        if row is None:
            return None
        return SignInCandidate(to_account(row), row["password_hash"], row["device_id"])

    async def get(self, account_id: UUID) -> AppAccount | None:
        row = await self._fetchrow(
            "SELECT * FROM accounts WHERE id = $1", account_id, context_label="cuenta"
        )
        return to_account(row) if row else None

    async def find_by_twitch(self, twitch_id: str) -> AppAccount | None:
        """De quién es una cuenta de Twitch vinculada, de streamer o de bot."""
        row = await self._fetchrow(
            """
            SELECT a.* FROM tokens t JOIN accounts a ON a.id = t.account_id
            WHERE t.user_id = $1 AND t.role IS NOT NULL
            """,
            twitch_id,
            context_label="cuenta de Twitch que entra",
        )
        return to_account(row) if row else None

    async def get_owner(self) -> AppAccount | None:
        """Quien administra el servidor. None si todavía no se instala."""
        row = await self._fetchrow(
            "SELECT * FROM accounts WHERE is_owner", context_label="quien administra"
        )
        return to_account(row) if row else None

    async def get_password_hash(self, account_id: UUID) -> str | None:
        row = await self._fetchrow(
            "SELECT password_hash FROM accounts WHERE id = $1",
            account_id,
            context_label="contraseña de la cuenta",
        )
        return row["password_hash"] if row else None

    async def has_email(self, email: str) -> bool:
        row = await self._fetchrow(
            "SELECT 1 FROM accounts WHERE email = lower($1)",
            email,
            context_label="correo en uso",
        )
        return row is not None

    async def change_email(self, fingerprint: bytes) -> tuple[AppAccount, str] | None:
        """Gasta el enlace y cambia el correo. Retorna la cuenta y el correo anterior.

        None si el enlace no sirve, o si entretanto otra cuenta tomó ese correo.
        """

        async def _change(conn: asyncpg.Connection) -> asyncpg.Record | None:
            link = await conn.fetchrow(
                """
                UPDATE one_time_links l SET used_at = now()
                FROM accounts a
                WHERE l.secret_hash = $1 AND l.kind = 'change_email'
                    AND l.used_at IS NULL AND l.expires_at > now()
                    AND a.id = l.account_id
                RETURNING l.account_id, l.email, a.email AS previous
                """,
                fingerprint,
            )
            if link is None:
                return None
            # Los enlaces que se enviaron al correo anterior dejan de servir.
            await conn.execute(
                "DELETE FROM one_time_links WHERE account_id = $1 AND used_at IS NULL",
                link["account_id"],
            )
            return await conn.fetchrow(
                """
                UPDATE accounts SET email = $2, email_verified_at = now()
                WHERE id = $1 RETURNING *, $3::text AS previous
                """,
                link["account_id"],
                link["email"],
                link["previous"],
            )

        try:
            row = await self._with_transaction(_change, "correo nuevo")
        except asyncpg.UniqueViolationError:
            return None
        return (to_account(row), row["previous"]) if row else None

    async def set_password(self, account_id: UUID, password_hash: str) -> None:
        """Cambia la contraseña. Los enlaces que se pidieron antes dejan de servir."""
        await self._execute(
            """
            WITH gone AS (
                DELETE FROM one_time_links
                WHERE account_id = $1
                    AND kind IN ('reset_password', 'sign_in_code', 'change_email')
            )
            UPDATE accounts SET password_hash = $2, password_changed_at = now()
            WHERE id = $1
            """,
            account_id,
            password_hash,
            context_label="contraseña",
        )

    async def set_protection(self, account_id: UUID, name: str, *, is_on: bool) -> None:
        """Enciende o apaga un refuerzo."""
        if name not in _PROTECTIONS:
            raise ValueError(name)
        await self._execute(
            # El nombre es uno de los dos de arriba, no un dato de afuera.
            f"UPDATE accounts SET {name} = $2 WHERE id = $1",  # noqa: S608
            account_id,
            is_on,
            context_label="refuerzo",
        )

    async def get_preferences(self, account_id: UUID) -> Preferences:
        row = await self._fetchrow(
            "SELECT text_size, hide_bots FROM accounts WHERE id = $1",
            account_id,
            context_label="preferencias",
        )
        if row is None:
            return Preferences(None, False)
        return Preferences(row["text_size"], row["hide_bots"])

    async def save_preferences(
        self, account_id: UUID, preferences: Preferences
    ) -> None:
        await self._execute(
            "UPDATE accounts SET text_size = $2, hide_bots = $3 WHERE id = $1",
            account_id,
            preferences.text_size,
            preferences.hide_bots,
            context_label="preferencias",
        )

    async def forget_agent_usage(self, account_id: UUID) -> None:
        """Con otra clave de Gemini, lo consumido con la anterior ya no cuenta."""
        await self._execute(
            "DELETE FROM api_consumption_log WHERE account_id = $1",
            account_id,
            context_label="consumo del agente",
        )

    async def count_strong_ways(self, account_id: UUID) -> int:
        """Llaves de acceso y cuentas de Twitch con que se puede entrar."""
        row = await self._fetchrow(
            """
            SELECT (SELECT count(*) FROM account_passkeys WHERE account_id = $1)
                + (SELECT count(*) FROM tokens
                    WHERE account_id = $1 AND role IS NOT NULL) AS total
            """,
            account_id,
            context_label="formas de entrar",
        )
        return row["total"] if row else 0

    async def create_link(
        self,
        kind: KeyKind,
        fingerprint: bytes,
        lifetime: timedelta,
        *,
        account_id: UUID | None = None,
        email: str | None = None,
    ) -> None:
        await self._execute(
            """
            INSERT INTO one_time_links
                (kind, secret_hash, account_id, email, expires_at)
            VALUES ($1, $2, $3, $4, now() + $5::interval)
            """,
            kind,
            fingerprint,
            account_id,
            email,
            lifetime,
            context_label="enlace nuevo",
        )

    async def get_link(self, kind: KeyKind, fingerprint: bytes) -> Link | None:
        """Un enlace que todavía sirve, sin gastarlo."""
        row = await self._fetchrow(
            """
            SELECT account_id, email, expires_at FROM one_time_links
            WHERE secret_hash = $1 AND kind = $2
                AND used_at IS NULL AND expires_at > now()
            """,
            fingerprint,
            kind,
            context_label="enlace",
        )
        if row is None:
            return None
        return Link(row["account_id"], row["email"], row["expires_at"])

    async def create_account(
        self,
        email: str,
        name: str,
        password_hash: str,
        privacy_version: str,
        *,
        invite: bytes | None,
    ) -> AppAccount | None:
        """Crea una cuenta y gasta su invitación. Sin una, es la de quien administra.

        Retorna None si la invitación ya no sirve, o si el correo ya tiene cuenta: en
        ese caso la invitación no se gasta.
        """
        account_id = uuid4()
        audit_key = base64.b64encode(os.urandom(_AUDIT_KEY_BYTES)).decode()
        sealed = get_vault().seal(_AUDIT_KEY_PURPOSE, (str(account_id),), audit_key)
        row = await self._fetchrow(
            """
            WITH invited AS (
                SELECT id FROM one_time_links
                WHERE secret_hash = $7 AND kind = 'invite'
                    AND used_at IS NULL AND expires_at > now()
                    AND (email IS NULL OR email = lower($2))
                FOR UPDATE
            ), created AS (
                INSERT INTO accounts (
                    id, email, name, password_hash, password_changed_at,
                    privacy_version, privacy_accepted_at, audit_key, is_owner
                )
                SELECT $1, lower($2), $3, $4, now(), $5, now(), $6, $7::bytea IS NULL
                WHERE $7::bytea IS NULL OR EXISTS (SELECT 1 FROM invited)
                ON CONFLICT (email) DO NOTHING
                RETURNING *
            ), spent AS (
                UPDATE one_time_links SET used_at = now()
                WHERE id IN (SELECT id FROM invited) AND EXISTS (SELECT 1 FROM created)
            )
            SELECT * FROM created
            """,
            account_id,
            email,
            name,
            password_hash,
            privacy_version,
            sealed,
            invite,
            context_label="cuenta nueva",
        )
        return to_account(row) if row else None

    async def adopt_legacy_data(self, account_id: UUID) -> None:
        """Deja en una cuenta lo que se guardó antes de que existieran las cuentas.

        Son las personas con sus apodos y marcas de bot, el modelo del agente y su
        consumo. Se copia una sola vez: después, quitar un apodo aquí no lo devuelve.
        """
        await self._execute(
            """
            WITH people AS (
                INSERT INTO account_people (account_id, user_id, nickname, is_bot)
                SELECT $1, user_id, nullif(nickname, ''), is_bot FROM users
                WHERE NOT EXISTS (SELECT 1 FROM account_people)
                ON CONFLICT DO NOTHING
            ), consumption AS (
                UPDATE api_consumption_log SET account_id = $1 WHERE account_id IS NULL
            )
            UPDATE accounts SET agent_model = s.value
            FROM app_settings s
            WHERE id = $1 AND agent_model IS NULL AND s.key = 'active_model'
            """,
            account_id,
            context_label="datos de antes",
        )

    async def verify_email(self, fingerprint: bytes) -> AppAccount | None:
        """Gasta el enlace y confirma el correo al que se envió."""
        row = await self._fetchrow(
            """
            WITH spent AS (
                UPDATE one_time_links SET used_at = now()
                WHERE secret_hash = $1 AND kind = 'verify_email'
                    AND used_at IS NULL AND expires_at > now()
                RETURNING account_id, email
            )
            UPDATE accounts a
            SET email_verified_at = coalesce(a.email_verified_at, now())
            FROM spent WHERE a.id = spent.account_id AND a.email = spent.email
            RETURNING a.*
            """,
            fingerprint,
            context_label="correo confirmado",
        )
        return to_account(row) if row else None

    async def reset_password(
        self, fingerprint: bytes, password_hash: str
    ) -> AppAccount | None:
        """Gasta el enlace y deja la contraseña nueva como única forma de entrar.

        Si alguien más había entrado, pudo dejar su equipo, su llave o su Twitch: se
        quitan todos, y la persona vuelve a agregar los suyos.
        """

        async def _reset(conn: asyncpg.Connection) -> asyncpg.Record | None:
            account_id = await conn.fetchval(
                """
                UPDATE one_time_links SET used_at = now()
                WHERE secret_hash = $1 AND kind = 'reset_password'
                    AND used_at IS NULL AND expires_at > now()
                RETURNING account_id
                """,
                fingerprint,
            )
            if account_id is None:
                return None
            for table in _WAYS_IN:
                # Los nombres son una constante de este módulo.
                await conn.execute(
                    f"DELETE FROM {table} WHERE account_id = $1",  # noqa: S608
                    account_id,
                )
            await conn.execute(
                "DELETE FROM one_time_links WHERE account_id = $1 AND kind <> 'invite'",
                account_id,
            )
            # El canal sigue siendo de la cuenta, con sus datos: solo hay que volver a
            # vincularlo.
            await conn.execute(
                "UPDATE account_channels SET is_current = false WHERE account_id = $1",
                account_id,
            )
            # Quien abre el enlace demuestra que el correo es suyo.
            return await conn.fetchrow(
                """
                UPDATE accounts SET
                    password_hash = $2,
                    password_changed_at = now(),
                    -- Sin llaves ni Twitch, exigirlos no dejaría entrar.
                    only_strong_sign_in = false,
                    email_verified_at = coalesce(email_verified_at, now())
                WHERE id = $1 RETURNING *
                """,
                account_id,
                password_hash,
            )

        row = await self._with_transaction(_reset, "contraseña nueva")
        return to_account(row) if row else None

    async def count_code_attempt(self, fingerprint: bytes) -> AppAccount | None:
        """Cuenta un intento con el código. None si ya no sirve o se intentó mucho."""
        row = await self._fetchrow(
            """
            WITH counted AS (
                UPDATE one_time_links SET attempts = attempts + 1
                WHERE secret_hash = $1 AND kind = 'sign_in_code' AND attempts < $2
                    AND used_at IS NULL AND expires_at > now()
                RETURNING account_id
            )
            SELECT a.* FROM accounts a JOIN counted ON a.id = counted.account_id
            """,
            fingerprint,
            MAX_CODE_ATTEMPTS,
            context_label="intento con un código",
        )
        return to_account(row) if row else None

    async def spend_code(self, fingerprint: bytes) -> bool:
        """Gasta el código correcto. Dos a la vez no entran dos veces."""
        row = await self._fetchrow(
            """
            UPDATE one_time_links SET used_at = now()
            WHERE secret_hash = $1 AND kind = 'sign_in_code' AND used_at IS NULL
            RETURNING id
            """,
            fingerprint,
            context_label="código usado",
        )
        return row is not None
