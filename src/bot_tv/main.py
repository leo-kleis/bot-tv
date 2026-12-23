"""Punto de entrada de bot-tv: servidor web y bot en el mismo bucle asyncio.

El servidor web abre siempre, aunque falten las cuentas de Twitch: se conectan desde
Configuración. El bot se inicia aparte (`BotRuntime`) y, si falla, la web sigue en pie.
La terminal muestra los registros del backend.
"""

from __future__ import annotations

import asyncio
import logging
import os
import sys
from pathlib import Path
from typing import Any

import asyncpg
import uvicorn

from bot_tv.config import (
    ServerConfigError,
    ServerSettings,
    get_vault,
    init_vault,
    load_server_config,
)
from bot_tv.database import (
    DatabaseConnectionError,
    ServerSettingsRepository,
    TokenRepository,
    init_pg_pool,
)
from bot_tv.event_bus import EventBus
from bot_tv.runtime import BotRuntime
from bot_tv.utils.env import (
    APP_ENV,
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
from bot_tv.web.server import create_app

LOGGER = logging.getLogger(__name__)
_DEFAULT_FORWARDED_ALLOW_IPS = "127.0.0.1,::1"
NOT_INSTALLED_MSG = "Falta la dirección de la base de datos: define DATABASE_URL."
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


def _create_server(runtime: BotRuntime, event_bus: EventBus) -> uvicorn.Server:
    app = create_app(runtime, event_bus)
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
    app.state.server = server
    app.state.ws_manager.set_shutdown_callback(
        lambda: setattr(server, "should_exit", True)
    )
    LOGGER.info(
        "Dashboard [%s] en %s://%s:%d",
        APP_ENV.upper(),
        "https" if certfile else "http",
        WEB_HOST,
        WEB_PORT,
    )
    return server


async def _serve(pool: asyncpg.Pool) -> None:
    event_bus = EventBus()
    settings = ServerSettings(ServerSettingsRepository(pool), get_vault())
    await settings.load()
    # Va después de leer los ajustes: si faltan tablas, no llega a tocar los tokens.
    await TokenRepository(pool).convert_legacy_tokens()
    await settings.import_from_environment()
    runtime = BotRuntime(pool, event_bus, settings)
    server = _create_server(runtime, event_bus)
    await runtime.start()
    try:
        await server.serve()
    finally:
        await runtime.stop()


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
    try:
        config = load_server_config()
    except ServerConfigError as exc:
        LOGGER.critical("%s", exc)
        sys.exit(1)
    if config is None:
        LOGGER.critical(NOT_INSTALLED_MSG)
        sys.exit(1)
    init_vault(config.master_key)
    try:
        pool = await init_pg_pool(config.database_url)
    except DatabaseConnectionError as exc:
        LOGGER.critical("No se pudo conectar a la base de datos PostgreSQL: %s", exc)
        sys.exit(1)
    LOGGER.info("Conexión con PostgreSQL establecida.")

    init_http_client()
    try:
        await _serve(pool)
    except asyncpg.UndefinedTableError:
        LOGGER.critical(OUTDATED_DATABASE_MSG)
        sys.exit(1)
    finally:
        await close_http_client()
        await pool.close()


def main() -> None:
    """Inicia la aplicación web."""
    setup_logging(level=logging.INFO)
    try:
        asyncio.run(_run())
    except KeyboardInterrupt:
        LOGGER.warning("Apagando bot-tv...")


if __name__ == "__main__":
    main()
