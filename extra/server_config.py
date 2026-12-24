"""Usa la configuración interna del servidor desde la terminal.

Uso: uv run python extra/server_config.py <comando>

  run <cmd...>  ejecuta un comando con la dirección de la base real en DATABASE_URL
  status        dice de dónde sale la configuración, sin mostrarla
  new-key       crea una clave maestra, para los secretos de un hosting
  set-database  usa la base que diga NEW_DATABASE_URL en esta terminal, con la misma
                clave maestra: cambio su contrasena, o se restauro un respaldo en otra
"""

from __future__ import annotations

import asyncio
import os
import shutil
import subprocess
import sys

from bot_tv.config import (
    ServerConfig,
    ServerConfigError,
    Vault,
    format_master_key,
    load_server_config,
    new_master_key,
    read_server_file,
    save_server_config,
)
from bot_tv.database.connection import DatabaseConnectionError, init_pg_pool
from bot_tv.install.stage import OutdatedDatabaseError, Stage, find_stage
from bot_tv.utils import env  # noqa: F401  (carga .env mientras exista)

NOT_INSTALLED_MSG = "Este servidor no está instalado: abre la app para hacerlo."


def run(command: list[str]) -> int:
    config = load_server_config()
    if config is None:
        raise ServerConfigError(NOT_INSTALLED_MSG)
    program = shutil.which(command[0])
    if program is None:
        raise ServerConfigError(f"No se encontró '{command[0]}'.")
    # Va por el entorno para que la clave no aparezca en ningún comando.
    urls = dict.fromkeys(("DATABASE_URL", "DIRECT_URL"), config.database_url)
    environment = {**os.environ, **urls}
    # El comando lo escribe quien administra el servidor, en su propia consola.
    return subprocess.run(  # noqa: S603
        [program, *command[1:]], env=environment, check=False
    ).returncode


def status() -> str:
    if os.getenv("MASTER_KEY"):
        return "La configuración sale de las variables del servidor."
    if load_server_config() is None:
        return NOT_INSTALLED_MSG
    return "La configuración sale de la carpeta protegida."


async def set_database(address: str) -> str:
    config = read_server_file()
    if config is None:
        raise ServerConfigError(NOT_INSTALLED_MSG)
    if not address:
        raise ServerConfigError("Define NEW_DATABASE_URL con la dirección de la base.")
    try:
        pool = await init_pg_pool(address)
    except DatabaseConnectionError as e:
        raise ServerConfigError(str(e)) from None
    try:
        stage = await find_stage(pool, Vault(config.master_key))
    except OutdatedDatabaseError:
        stage = None
    finally:
        await pool.close()
    if stage is not Stage.DONE:
        raise ServerConfigError(
            "Esa base no es de esta instalación: está vacía, le faltan tablas o lo "
            "cifró otra clave maestra. No cambió nada."
        )
    save_server_config(ServerConfig(address, config.master_key))
    return "Listo. La app usará esa base la próxima vez que se abra."


def main() -> int:
    match sys.argv[1:]:
        case ["run", _, *_]:
            return run(sys.argv[2:])
        case ["status"]:
            print(status())
        case ["set-database"]:
            print(asyncio.run(set_database(os.getenv("NEW_DATABASE_URL", "").strip())))
        case ["new-key"]:
            print(format_master_key(new_master_key()))
        case _:
            print(__doc__)
            return 2
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except ServerConfigError as e:
        sys.exit(str(e))
