"""Entradas abiertas y navegadores conocidos."""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID

import asyncpg

from bot_tv.accounts.models import AppAccount, Session, SignInMethod
from bot_tv.database.repositories.account_repo import to_account
from bot_tv.database.repositories.base import BaseRepository


@dataclass(frozen=True, slots=True)
class OpenedSession:
    session: Session
    is_new_device: bool


@dataclass(frozen=True, slots=True)
class DeviceSession:
    """Una entrada, para la lista de dispositivos."""

    id: UUID
    device_id: UUID | None
    device: str
    address: str
    method: SignInMethod
    created_at: datetime
    last_seen_at: datetime


def _to_session(row: asyncpg.Record) -> Session:
    return Session(
        id=row["session_id"],
        account=to_account(row),
        device_id=row["device_id"],
        method=SignInMethod(row["method"]),
        expires_at=row["expires_at"],
        confirmed_at=row["confirmed_at"],
    )


class SessionRepository(BaseRepository):
    """Tablas account_sessions y account_devices."""

    async def open(
        self,
        session_id: UUID,
        account: AppAccount,
        fingerprint: bytes,
        browser: bytes,
        *,
        device: str,
        address: str,
        method: SignInMethod,
        lifetime: timedelta,
    ) -> OpenedSession | None:
        """Abre una entrada. None si la cuenta ya no está o está suspendida.

        Tampoco si su contraseña cambió después de leer la cuenta: quien estaba entrando
        lo hacía con lo que se acaba de reemplazar.
        """
        row = await self._fetchrow(
            """
            WITH owner AS (
                SELECT * FROM accounts WHERE id = $2 AND status = 'active'
                    AND password_changed_at IS NOT DISTINCT FROM $9::timestamptz
            ), device AS (
                INSERT INTO account_devices (account_id, secret_hash, name)
                SELECT id, sha256($4::bytea || convert_to(id::text, 'UTF8')), $5
                FROM owner
                ON CONFLICT (secret_hash)
                    DO UPDATE SET last_seen_at = now(), name = EXCLUDED.name
                -- xmax es 0 solo en una fila recién creada.
                RETURNING id, xmax = 0 AS is_new
            ), opened AS (
                INSERT INTO account_sessions (
                    id, account_id, device_id, secret_hash, method, address,
                    expires_at, confirmed_at
                )
                SELECT $1, $2, device.id, $3, $7, $6, now() + $8::interval, now()
                FROM device
                RETURNING id, device_id, method, expires_at, confirmed_at
            )
            SELECT owner.*, opened.id AS session_id, opened.device_id, opened.method,
                opened.expires_at, opened.confirmed_at, device.is_new
            FROM owner, device, opened
            """,
            session_id,
            account.id,
            fingerprint,
            browser,
            device,
            address,
            method,
            lifetime,
            account.password_changed_at,
            context_label="entrada nueva",
        )
        return OpenedSession(_to_session(row), row["is_new"]) if row else None

    async def touch(self, fingerprint: bytes) -> Session | None:
        """Lee una entrada vigente y anota que se usó."""
        row = await self._fetchrow(
            """
            WITH seen AS (
                UPDATE account_sessions SET last_seen_at = now()
                WHERE secret_hash = $1 AND expires_at > now()
                RETURNING *
            )
            SELECT a.*, seen.id AS session_id, seen.device_id, seen.method,
                seen.expires_at, seen.confirmed_at
            FROM seen JOIN accounts a ON a.id = seen.account_id
            WHERE a.status = 'active'
            """,
            fingerprint,
            context_label="entrada",
        )
        return _to_session(row) if row else None

    async def confirm(self, session_id: UUID) -> None:
        """Anota que la persona acaba de demostrar quién es."""
        await self._execute(
            "UPDATE account_sessions SET confirmed_at = now() WHERE id = $1",
            session_id,
            context_label="identidad confirmada",
        )

    async def list_open(self, account_id: UUID) -> list[DeviceSession]:
        rows = await self._fetch(
            """
            SELECT s.id, s.device_id, coalesce(d.name, '') AS device, s.address,
                s.method, s.created_at, s.last_seen_at
            FROM account_sessions s LEFT JOIN account_devices d
                ON d.id = s.device_id AND d.account_id = s.account_id
            WHERE s.account_id = $1 AND s.expires_at > now()
            ORDER BY s.last_seen_at DESC
            """,
            account_id,
            context_label="dispositivos",
        )
        return [
            DeviceSession(
                id=row["id"],
                device_id=row["device_id"],
                device=row["device"],
                address=row["address"],
                method=SignInMethod(row["method"]),
                created_at=row["created_at"],
                last_seen_at=row["last_seen_at"],
            )
            for row in rows
        ]

    async def close(self, account_id: UUID, session_ids: Collection[UUID]) -> None:
        await self._execute(
            """
            DELETE FROM account_sessions
            WHERE account_id = $1 AND id = ANY($2::uuid[])
            """,
            account_id,
            list(session_ids),
            context_label="cerrar entradas",
        )

    async def close_all(self, account_id: UUID, except_id: UUID | None) -> None:
        await self._execute(
            """
            DELETE FROM account_sessions
            WHERE account_id = $1 AND id IS DISTINCT FROM $2
            """,
            account_id,
            except_id,
            context_label="cerrar todas las entradas",
        )

    async def forget_device(self, account_id: UUID, device_id: UUID) -> bool:
        """Olvida un navegador y cierra sus entradas."""
        row = await self._fetchrow(
            """
            DELETE FROM account_devices WHERE account_id = $1 AND id = $2 RETURNING id
            """,
            account_id,
            device_id,
            context_label="olvidar un dispositivo",
        )
        return row is not None

    async def forget_other_devices(self, account_id: UUID, kept: UUID | None) -> None:
        """Olvida todos los navegadores menos uno, y cierra sus entradas."""

        async def _forget(conn: asyncpg.Connection) -> None:
            for table, column in (
                ("account_sessions", "device_id"),
                ("account_devices", "id"),
            ):
                # Los nombres son los de arriba, no un dato de afuera.
                query = f"""
                    DELETE FROM {table}
                    WHERE account_id = $1 AND {column} IS DISTINCT FROM $2
                """  # noqa: S608
                await conn.execute(query, account_id, kept)

        await self._with_transaction(_forget, "olvidar los demás dispositivos")

    async def purge(self, unverified_after: timedelta, forget_after: timedelta) -> None:
        """Borra lo vencido: entradas, enlaces, intentos y cuentas sin confirmar."""

        async def _purge(conn: asyncpg.Connection) -> None:
            await conn.execute("DELETE FROM account_sessions WHERE expires_at <= now()")
            await conn.execute("DELETE FROM one_time_links WHERE expires_at <= now()")
            await conn.execute(
                """
                DELETE FROM sign_in_throttle
                WHERE last_failure_at < now() - $1::interval
                """,
                forget_after,
            )
            await conn.execute(
                """
                DELETE FROM accounts
                WHERE email_verified_at IS NULL AND NOT is_owner
                    AND created_at < now() - $1::interval
                """,
                unverified_after,
            )

        await self._with_transaction(_purge, "borrar lo vencido")
