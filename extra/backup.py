"""Respaldo completo de la base real, y su carga en una base vacia.

Uso: uv run python extra/backup.py <comando>

  save            copia la base entera a backups/completos/ (solo la lee)
  load <archivo>  la carga en la base vacia que diga DATABASE_URL en esta terminal

Lleva las cuentas y lo cifrado, y no la clave maestra: sin ella no se abre. Tiene datos
de personas: guardalo donde nadie mas llegue.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import sys
from datetime import datetime
from pathlib import Path

import asyncpg
from local_db import (
    BACKUPS_DIR,
    IMAGE,
    ROOT,
    LocalDbError,
    connection_environment,
    execute,
    source_environment,
)

FULL_BACKUPS_DIR = BACKUPS_DIR / "completos"
_COUNT_ROWS = """
    SELECT table_name, (xpath('/row/n/text()', query_to_xml(
        format('SELECT count(*) AS n FROM public.%I', table_name), false, true, ''
    )))[1]::text::bigint AS rows
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name
"""


def _in_docker(program: str, environment: dict[str, str]) -> tuple[str, ...]:
    """El programa de PostgreSQL. La clave va por el entorno, no en el comando."""
    forwarded = (part for name in environment for part in ("-e", name))
    return ("run", "--rm", "-i", *forwarded, IMAGE, program)


async def save(source: dict[str, str] | None = None) -> Path:
    """Copia todas las tablas. pg_dump abre una transaccion de solo lectura."""
    environment = source or source_environment()
    FULL_BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().astimezone().strftime("%Y%m%d-%H%M%S")
    target = FULL_BACKUPS_DIR / f"{stamp}.dump"
    partial = target.with_suffix(".partial")
    try:
        await execute(
            *("docker", *_in_docker("pg_dump", environment)),
            *("--schema=public", "--no-owner", "--no-privileges", "--format=custom"),
            env={**os.environ, **environment},
            stdout=partial,
        )
        partial.replace(target)
    finally:
        partial.unlink(missing_ok=True)
    print(f"Respaldo completo: {target.relative_to(ROOT)}")
    return target


async def load(dump: Path, address: str) -> dict[str, int]:
    """Carga un respaldo. Solo en una base sin tablas: nunca encima de otra."""
    if not dump.is_file():
        raise LocalDbError(f"No existe el archivo {dump}.")
    environment = connection_environment(address)
    conn = await asyncpg.connect(address)
    try:
        if await conn.fetch(_COUNT_ROWS):
            raise LocalDbError("Esa base ya tiene tablas. No se cargo nada.")
        await conn.execute("DROP SCHEMA IF EXISTS public")
        await execute(
            *("docker", *_in_docker("pg_restore", environment)),
            *("--dbname", environment["PGDATABASE"]),
            *("--no-owner", "--no-privileges", "--exit-on-error"),
            env={**os.environ, **environment},
            stdin=dump,
        )
        rows = {row["table_name"]: row["rows"] for row in await conn.fetch(_COUNT_ROWS)}
    finally:
        await conn.close()
    print(f"Cargado: {len(rows)} tablas, {sum(rows.values())} filas.")
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("save")
    commands.add_parser("load").add_argument("file", type=Path)
    arguments = parser.parse_args()
    try:
        if arguments.command == "save":
            asyncio.run(save())
            return
        # Solo de la terminal: la direccion de .env o la guardada son la base en uso.
        address = os.environ.get("DATABASE_URL", "")
        if not address:
            raise LocalDbError("Define DATABASE_URL con la direccion de la base vacia.")
        asyncio.run(load(arguments.file, address))
    except LocalDbError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
