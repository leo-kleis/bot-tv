"""Qué falta para que el servidor esté instalado."""

from __future__ import annotations

import asyncio
import logging
import os
import shutil
from enum import StrEnum
from pathlib import Path

import asyncpg

from bot_tv.config import SealError, ServerConfig, Vault

LOGGER = logging.getLogger(__name__)

_PROJECT_ROOT = Path(__file__).resolve().parents[3]
_MIGRATE_TIMEOUT_SECONDS = 120.0


class Stage(StrEnum):
    DATABASE = "database"
    # La base ya tiene datos cifrados con otra clave maestra: la de la copia.
    MASTER_KEY = "master_key"
    OWNER = "owner"
    DONE = "done"


class OutdatedDatabaseError(Exception):
    """A la base le faltan tablas de esta versión, y ya tiene datos de otra."""


async def find_stage(pool: asyncpg.Pool, vault: Vault) -> Stage:
    """Qué sigue en una base a la que ya se pudo conectar."""
    if not await _has_tables(pool):
        raise OutdatedDatabaseError
    if not await _opens_with(pool, vault):
        return Stage.MASTER_KEY
    has_owner = await pool.fetchval(
        "SELECT EXISTS (SELECT 1 FROM accounts WHERE is_owner)"
    )
    return Stage.DONE if has_owner else Stage.OWNER


async def _has_tables(pool: asyncpg.Pool) -> bool:
    return await pool.fetchval(
        # La última que se agregó: con una base más antigua, guardar fallaría.
        "SELECT to_regclass('public.visited_samples') IS NOT NULL"
    )


async def _opens_with(pool: asyncpg.Pool, vault: Vault) -> bool:
    """Si la clave abre lo que la base ya tiene cifrado. Con nada cifrado, sirve."""
    # Basta uno de cada tipo: todos salen de la misma clave maestra.
    samples = await pool.fetch(
        """
        (SELECT 'account-audit-key' AS purpose, ARRAY[id::text] AS context,
            audit_key AS sealed FROM accounts LIMIT 1)
        UNION ALL
        (SELECT 'server-setting', ARRAY[name], value
            FROM server_settings WHERE is_secret LIMIT 1)
        UNION ALL
        (SELECT 'twitch-token', ARRAY[user_id, 'token'], token
            FROM tokens WHERE token LIKE 'v1.%' LIMIT 1)
        """
    )
    try:
        for sample in samples:
            vault.unseal(sample["purpose"], sample["context"], sample["sealed"])
    except SealError:
        return False
    return True


async def is_empty(pool: asyncpg.Pool) -> bool:
    """Una base recién creada, sin ninguna tabla."""
    return not await pool.fetchval(
        "SELECT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public')"
    )


async def create_tables(config: ServerConfig) -> bool:
    """Crea las tablas en una base vacía, con las migraciones de Prisma."""
    pnpm = shutil.which("pnpm")
    if pnpm is None:
        return False
    urls = dict.fromkeys(("DATABASE_URL", "DIRECT_URL"), config.database_url)
    process = await asyncio.create_subprocess_exec(
        *(pnpm, "exec", "prisma", "migrate", "deploy"),
        cwd=_PROJECT_ROOT,
        # Va por el entorno para que la dirección no aparezca en ningún comando.
        env={**os.environ, **urls},
        stdin=asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.DEVNULL,
    )
    try:
        code = await asyncio.wait_for(process.wait(), _MIGRATE_TIMEOUT_SECONDS)
    except TimeoutError:
        process.kill()
        return False
    if code != 0:
        LOGGER.error("Prisma no pudo crear las tablas (código %d).", code)
    return code == 0
