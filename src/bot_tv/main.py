"""Punto de entrada de bot-tv: servidor web y bot en el mismo bucle asyncio.

El servidor web abre siempre, aunque falten las cuentas de Twitch: se conectan desde
Configuración. El bot de cada cuenta va aparte (`Runtimes`) y, si falla, la web sigue.
La terminal muestra los registros del backend.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import os
import sys
from pathlib import Path
from typing import Any

import asyncpg
import uvicorn
from starlette.types import ASGIApp

from bot_tv.config import (
    ServerConfig,
    ServerConfigError,
    Vault,
    get_vault,
    has_environment_key,
    init_vault,
    load_server_config,
)
from bot_tv.database import DatabaseConnectionError, init_pg_pool
from bot_tv.database.repositories import AccountSecretName
from bot_tv.install import OutdatedDatabaseError, Stage, find_stage, run_installer
from bot_tv.runtimes import Runtimes
from bot_tv.services import audit_folder_for, create_services, is_prisma_database
from bot_tv.utils.env import (
    APP_ENV,
    GEMINI_API_KEY,
    IDLE_SHUTDOWN_SECONDS,
    IS_DEV,
    MAX_WS_CLIENTS,
    WEB_HOST,
    WEB_PORT,
)
from bot_tv.utils.logger import setup_logging
from bot_tv.utils.network import (
    close_http_client,
    get_port_process_info,
    init_http_client,
    is_port_in_use,
)
from bot_tv.web.announce import OtherServerError, announced
from bot_tv.web.origin import LOCALHOST_HOSTNAMES
from bot_tv.web.server import create_app

LOGGER = logging.getLogger(__name__)
_DEFAULT_FORWARDED_ALLOW_IPS = "127.0.0.1,::1"
OTHER_KEY_MSG = (
    "MASTER_KEY no es la clave de esta base: define la de la copia que se guardó al "
    "instalar la app."
)
OUTDATED_DATABASE_MSG = (
    "A la base de datos le faltan tablas de esta versión: ejecuta `pnpm prisma:deploy`."
)


def _local_certificates() -> tuple[str, str] | None:
    """Certificado y clave de certs/ para probar la PWA en la red local.

    En producción el TLS queda en el proxy (Tailscale o la nube).
    """
    certs_dir = Path("certs")
    if not IS_DEV or not certs_dir.exists():
        return None
    keys = sorted(certs_dir.glob("*-key.pem"))
    certificates = [f for f in sorted(certs_dir.glob("*.pem")) if f not in keys]
    if not keys or not certificates:
        return None
    return str(certificates[0]), str(keys[0])


async def _require_free_port() -> None:
    if not await asyncio.to_thread(is_port_in_use, WEB_PORT, WEB_HOST):
        return
    info = await asyncio.to_thread(get_port_process_info, WEB_PORT)
    owner = f"por '{info[1]}' (PID {info[0]})" if info else "por otro programa"
    LOGGER.critical(
        "El puerto %d está ocupado %s. Ciérralo antes de iniciar bot-tv.",
        WEB_PORT,
        owner,
    )
    sys.exit(1)


def _create_server(app: ASGIApp) -> uvicorn.Server:
    certificates = _local_certificates()
    certfile, keyfile = certificates or (None, None)
    server = uvicorn.Server(
        uvicorn.Config(
            app,
            host=WEB_HOST,
            port=WEB_PORT,
            log_level="info",
            log_config=None,
            loop="none",
            ssl_certfile=certfile,
            ssl_keyfile=keyfile,
            timeout_graceful_shutdown=2,
            proxy_headers=True,
            forwarded_allow_ips=os.getenv("FORWARDED_ALLOW_IPS", "").strip()
            or _DEFAULT_FORWARDED_ALLOW_IPS,
        )
    )
    LOGGER.info(
        "Dashboard [%s] en %s://%s:%d",
        APP_ENV.upper(),
        "https" if certfile else "http",
        WEB_HOST,
        WEB_PORT,
    )
    return server


async def _serve(pool: asyncpg.Pool, config: ServerConfig) -> None:
    folder = audit_folder_for(config.database_url)
    is_prisma = is_prisma_database(config.database_url)
    services = await create_services(pool, get_vault(), folder, is_prisma=is_prisma)
    # Va después de leer los ajustes: si faltan tablas, no llega a tocar los tokens.
    await services.tokens.convert_legacy_tokens()
    await services.settings.import_from_environment()
    if owner := await services.accounts.get_owner():
        await services.accounts.adopt_legacy_data(owner.id)
        if GEMINI_API_KEY:
            gemini = AccountSecretName.GEMINI_KEY
            await services.secrets.save_first(owner.id, gemini, GEMINI_API_KEY)
        if services.settings.install_step:
            # Si la instalación se cortó justo después de crear la cuenta, faltó esto.
            await services.tokens.adopt_legacy_accounts(owner.id)
    runtimes = Runtimes(pool, services)
    app = create_app(runtimes, services)
    server = _create_server(app)
    app.state.server = server
    app.state.ws_manager.set_shutdown_callback(
        lambda: setattr(server, "should_exit", True)
    )
    await services.start()
    await runtimes.start()
    try:
        await server.serve()
    finally:
        await runtimes.stop()
        await services.close()


def _handle_loop_error(
    loop: asyncio.AbstractEventLoop, context: dict[str, Any]
) -> None:
    """Que el navegador corte una conexión de golpe no es un error de la app.

    Pasa, por ejemplo, al ir a la página de Twitch: en Windows, asyncio falla al cerrar
    un socket que el otro lado ya cerró (python/cpython#160429).
    """
    if isinstance(context.get("exception"), ConnectionResetError):
        LOGGER.debug("El navegador cortó una conexión.")
        return
    loop.default_exception_handler(context)


async def _run() -> None:
    asyncio.get_running_loop().set_exception_handler(_handle_loop_error)
    LOGGER.info(
        "Iniciando bot-tv | Entorno: %s (max_ws=%d, idle=%ds)",
        APP_ENV.upper(),
        MAX_WS_CLIENTS,
        IDLE_SHUTDOWN_SECONDS,
    )
    await _require_free_port()
    init_http_client()
    try:
        config = await _install_if_needed()
        if config is None:
            return
        init_vault(config.master_key)
        pool = await init_pg_pool(config.database_url)
        LOGGER.info("Conexión con PostgreSQL establecida.")
        # Los demás equipos de la red solo pueden entrar con certificado.
        is_on_network = _local_certificates() and WEB_HOST not in LOCALHOST_HOSTNAMES
        name = announced(WEB_PORT) if is_on_network else contextlib.nullcontext()
        try:
            async with name:
                await _serve(pool, config)
        finally:
            await pool.close()
    except (ServerConfigError, OtherServerError) as exc:
        LOGGER.critical("%s", exc)
        sys.exit(1)
    except DatabaseConnectionError as exc:
        LOGGER.critical(
            "No se pudo conectar a la base de datos PostgreSQL: %s Si su dirección "
            "cambió, mira la sección 7 de docs/seguridad.md.",
            exc,
        )
        sys.exit(1)
    except OutdatedDatabaseError:
        LOGGER.critical(OUTDATED_DATABASE_MSG)
        sys.exit(1)
    finally:
        await close_http_client()


async def _install_if_needed() -> ServerConfig | None:
    """La configuración de un servidor ya instalado. None si se cerró sin terminar."""
    config = load_server_config()
    stage = Stage.DATABASE
    if config is not None:
        pool = await init_pg_pool(config.database_url)
        try:
            stage = await find_stage(pool, Vault(config.master_key))
        finally:
            await pool.close()
    if stage is Stage.DONE:
        return config
    if stage is Stage.MASTER_KEY and has_environment_key():
        raise ServerConfigError(OTHER_KEY_MSG)
    return await run_installer(config, stage, _create_server)


def main() -> None:
    """Inicia la aplicación web."""
    setup_logging(level=logging.INFO)
    try:
        asyncio.run(_run())
    except KeyboardInterrupt:
        LOGGER.warning("Apagando bot-tv...")


if __name__ == "__main__":
    main()
