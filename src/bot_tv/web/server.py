"""App Starlette: monta el servidor web, WebSocket y la REST API."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import shutil
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import TYPE_CHECKING

from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.gzip import GZipMiddleware
from starlette.requests import Request
from starlette.responses import (
    FileResponse,
    JSONResponse,
    PlainTextResponse,
    RedirectResponse,
    Response,
)
from starlette.routing import Mount, Route, WebSocketRoute
from starlette.websockets import WebSocket

from bot_tv.accounts import AccessError
from bot_tv.audit import AuditUnavailableError
from bot_tv.utils.env import (
    IS_DEV,
    WEB_HOST,
    WEB_PORT,
)
from bot_tv.visited import VisitError
from bot_tv.web.api import (
    endpoint_analytics_chat_activity,
    endpoint_analytics_followers_events,
    endpoint_analytics_followers_growth,
    endpoint_analytics_messages,
    endpoint_analytics_overview,
    endpoint_analytics_stream_events,
    endpoint_analytics_stream_sessions,
    endpoint_analytics_top_chatters,
    endpoint_analytics_viewers_timeline,
    endpoint_clear_agent_chat,
    endpoint_confirm_with_twitch,
    endpoint_connect_account,
    endpoint_create_clip,
    endpoint_disconnect_account,
    endpoint_enter_with_twitch,
    endpoint_exit,
    endpoint_get_accounts,
    endpoint_get_avatar,
    endpoint_get_chat_accounts,
    endpoint_get_ffz_emotes,
    endpoint_get_models,
    endpoint_get_rpm,
    endpoint_get_user_detail,
    endpoint_list_users,
    endpoint_moderation_ban,
    endpoint_moderation_delete_message,
    endpoint_moderation_purge,
    endpoint_moderation_unban,
    endpoint_search_categories,
    endpoint_search_users,
    endpoint_send_chat_message,
    endpoint_set_nickname,
    endpoint_start_bot,
    endpoint_switch_model,
    endpoint_sync_followers,
    endpoint_sync_user_roles,
    endpoint_talk,
    endpoint_twitch_callback,
    endpoint_update_stream_info,
    endpoint_update_user_roles,
    endpoint_user_messages,
    me,
)
from bot_tv.web.api.admin import admin_routes
from bot_tv.web.api.channels import channel_routes, handle_visit_error
from bot_tv.web.api.helpers import (
    BotUnavailableError,
    NotFoundError,
    handle_access_error,
    handle_audit_unavailable,
    handle_bot_unavailable,
    handle_not_found,
)
from bot_tv.web.api.install import (
    endpoint_copy_master_key,
    endpoint_get_install,
    endpoint_next_step,
    endpoint_save_twitch_app,
)
from bot_tv.web.api.mail import (
    endpoint_change_mail,
    endpoint_connect_mail,
    endpoint_discard_mail,
    endpoint_get_mail,
    endpoint_google_callback,
    endpoint_test_mail,
    endpoint_try_mail,
)
from bot_tv.web.api.me import (
    endpoint_add_passkey,
    endpoint_change_email,
    endpoint_change_password,
    endpoint_change_protection,
    endpoint_get_me,
    endpoint_list_devices,
    endpoint_list_passkeys,
    endpoint_remove_passkey,
    endpoint_start_adding_passkey,
)
from bot_tv.web.api.own_data import endpoint_delete_account, endpoint_export
from bot_tv.web.api.preferences import (
    endpoint_get_preferences,
    endpoint_remove_gemini_key,
    endpoint_save_gemini_key,
    endpoint_save_preferences,
)
from bot_tv.web.api.session import (
    endpoint_close_device,
    endpoint_confirm,
    endpoint_get_invitation,
    endpoint_get_privacy,
    endpoint_get_session,
    endpoint_register,
    endpoint_request_recovery,
    endpoint_reset_password,
    endpoint_sign_in,
    endpoint_sign_in_code,
    endpoint_sign_in_passkey,
    endpoint_sign_out,
    endpoint_start_passkey,
    endpoint_verify_email,
)
from bot_tv.web.files import (
    DIST_DIR,
    FRONTEND_MISSING_MSG,
    SmartCacheStaticFiles,
    revalidated_file,
)
from bot_tv.web.gate import (
    CALLBACK_PATH,
    GOOGLE_CALLBACK_PATH,
    HEALTH_PATH,
    INSTALL_API_PATH,
    INSTALL_PATH,
    PRIVACY_API_PATH,
    SESSION_PATH,
    Gate,
)
from bot_tv.web.ws_handler import WebSocketManager

if TYPE_CHECKING:
    from bot_tv.runtimes import Runtimes
    from bot_tv.services import Services

LOGGER = logging.getLogger(__name__)

PROJECT_ROOT = Path(__file__).resolve().parents[3]
FRONTEND_DIR = PROJECT_ROOT / "frontend"

UNKNOWN_API_MSG = "La dirección solicitada no existe en la API."


def create_app(runtimes: Runtimes, services: Services) -> Starlette:
    """Crea y configura la aplicación Starlette con todos los endpoints."""
    ws_manager = WebSocketManager(runtimes, services.sessions)
    if not (DIST_DIR / "index.html").exists():
        LOGGER.error("%s", FRONTEND_MISSING_MSG)

    homepage = revalidated_file("index.html")

    def view_page(request: Request) -> Response:
        # Un nombre con punto pide un archivo que no existe, no una vista.
        if "." in request.path_params["path"].rsplit("/", 1)[-1]:
            return PlainTextResponse("No encontrado.", status_code=404)
        return homepage(request)

    def install_page(request: Request) -> Response:
        if services.settings.install_step is None:
            return RedirectResponse("/", 303, {"Cache-Control": "no-store"})
        return homepage(request)

    async def unknown_api(request: Request) -> Response:
        return JSONResponse({"ok": False, "error": UNKNOWN_API_MSG}, status_code=404)

    async def healthcheck(request: Request) -> Response:
        return JSONResponse({"ok": True, "status": "healthy"})

    async def websocket_endpoint(ws: WebSocket) -> None:
        await ws_manager.handle(ws)

    routes = [
        Route("/", homepage),
        Route(HEALTH_PATH, healthcheck, methods=["GET"]),
        Route("/sw.js", revalidated_file("sw.js")),
        Route("/manifest.json", revalidated_file("manifest.json")),
        Route(
            "/favicon.ico",
            lambda r: FileResponse(DIST_DIR / "icons" / "icon-192.png"),
        ),
        WebSocketRoute("/ws", websocket_endpoint),
        # Entrar a la app. Las que se ven sin sesión están en `gate.py`.
        Route(SESSION_PATH, endpoint_get_session, methods=["GET"]),
        Route(PRIVACY_API_PATH, endpoint_get_privacy, methods=["GET"]),
        *(
            Route(f"{SESSION_PATH}/{name}", endpoint, methods=["POST"])
            for name, endpoint in {
                "password": endpoint_sign_in,
                "code": endpoint_sign_in_code,
                "twitch": endpoint_enter_with_twitch,
                "passkey/start": endpoint_start_passkey,
                "passkey": endpoint_sign_in_passkey,
                "close": endpoint_sign_out,
                "confirm": endpoint_confirm,
                "confirm/twitch": endpoint_confirm_with_twitch,
                "recover": endpoint_request_recovery,
                "reset": endpoint_reset_password,
                "invitation": endpoint_get_invitation,
                "register": endpoint_register,
                "verify": endpoint_verify_email,
                "close-device": endpoint_close_device,
            }.items()
        ),
        # Lo propio de la cuenta
        Route("/api/me", endpoint_get_me, methods=["GET"]),
        Route("/api/me/email", endpoint_change_email, methods=["POST"]),
        Route("/api/me/password", endpoint_change_password, methods=["POST"]),
        Route("/api/me/protection", endpoint_change_protection, methods=["POST"]),
        Route("/api/me/devices", endpoint_list_devices, methods=["GET"]),
        Route("/api/me/devices/close", me.endpoint_close_device, methods=["POST"]),
        Route("/api/me/passkeys", endpoint_list_passkeys, methods=["GET"]),
        Route("/api/me/passkeys", endpoint_add_passkey, methods=["POST"]),
        Route(
            "/api/me/passkeys/start", endpoint_start_adding_passkey, methods=["POST"]
        ),
        Route("/api/me/passkeys/remove", endpoint_remove_passkey, methods=["POST"]),
        Route("/api/me/export", endpoint_export, methods=["POST"]),
        Route("/api/me/delete", endpoint_delete_account, methods=["POST"]),
        Route("/api/preferences", endpoint_get_preferences, methods=["GET"]),
        Route("/api/preferences", endpoint_save_preferences, methods=["POST"]),
        Route("/api/preferences/gemini", endpoint_save_gemini_key, methods=["POST"]),
        Route(
            "/api/preferences/gemini/remove",
            endpoint_remove_gemini_key,
            methods=["POST"],
        ),
        # Los ajustes del servidor, solo para quien lo administra
        *admin_routes(),
        *channel_routes(),
        Route("/api/server/mail", endpoint_get_mail, methods=["GET"]),
        Route("/api/server/mail", endpoint_change_mail, methods=["POST"]),
        Route("/api/server/mail/test", endpoint_try_mail, methods=["POST"]),
        Route("/api/server/mail/discard", endpoint_discard_mail, methods=["POST"]),
        # Los pasos de la instalación que siguen a crear la cuenta
        Route(INSTALL_PATH, install_page),
        Route(INSTALL_API_PATH, endpoint_get_install, methods=["GET"]),
        *(
            Route(f"{INSTALL_API_PATH}/{name}", endpoint, methods=["POST"])
            for name, endpoint in {
                "next": endpoint_next_step,
                "key-copy": endpoint_copy_master_key,
                "twitch": endpoint_save_twitch_app,
                "mail": endpoint_connect_mail,
                "mail/test": endpoint_test_mail,
            }.items()
        ),
        # Cuentas de Twitch y bot (Configuración)
        Route("/api/accounts", endpoint_get_accounts, methods=["GET"]),
        Route(
            "/api/accounts/{role}/connect", endpoint_connect_account, methods=["POST"]
        ),
        Route(
            "/api/accounts/{role}/disconnect",
            endpoint_disconnect_account,
            methods=["POST"],
        ),
        Route(CALLBACK_PATH, endpoint_twitch_callback, methods=["GET"]),
        Route(GOOGLE_CALLBACK_PATH, endpoint_google_callback, methods=["GET"]),
        Route("/api/bot/start", endpoint_start_bot, methods=["POST"]),
        # REST API
        Route("/api/sync_followers", endpoint_sync_followers, methods=["POST"]),
        Route("/api/set_nickname", endpoint_set_nickname, methods=["POST"]),
        Route("/api/update_user_roles", endpoint_update_user_roles, methods=["POST"]),
        Route("/api/sync_user_roles", endpoint_sync_user_roles, methods=["POST"]),
        Route("/api/switch_model", endpoint_switch_model, methods=["POST"]),
        Route("/api/agent/clear", endpoint_clear_agent_chat, methods=["POST"]),
        Route("/api/talk", endpoint_talk, methods=["POST"]),
        Route("/api/rpm", endpoint_get_rpm, methods=["GET"]),
        Route("/api/models", endpoint_get_models, methods=["GET"]),
        Route("/api/exit", endpoint_exit, methods=["POST"]),
        Route("/api/create_clip", endpoint_create_clip, methods=["POST"]),
        Route("/api/users/search", endpoint_search_users, methods=["GET"]),
        Route(
            "/api/users/{username}/messages",
            endpoint_user_messages,
            methods=["GET"],
        ),
        Route(
            "/api/users/{username}/detail",
            endpoint_get_user_detail,
            methods=["GET"],
        ),
        Route("/api/users", endpoint_list_users, methods=["GET"]),
        Route("/api/chat_accounts", endpoint_get_chat_accounts, methods=["GET"]),
        Route("/api/send_chat_message", endpoint_send_chat_message, methods=["POST"]),
        Route("/api/avatar/{user_id}", endpoint_get_avatar, methods=["GET"]),
        Route("/api/emotes/ffz/{channel_id}", endpoint_get_ffz_emotes, methods=["GET"]),
        Route("/api/moderation/ban", endpoint_moderation_ban, methods=["POST"]),
        Route("/api/moderation/unban", endpoint_moderation_unban, methods=["POST"]),
        Route(
            "/api/moderation/delete_message",
            endpoint_moderation_delete_message,
            methods=["POST"],
        ),
        Route("/api/moderation/purge", endpoint_moderation_purge, methods=["POST"]),
        Route("/api/categories/search", endpoint_search_categories, methods=["GET"]),
        Route("/api/stream/update_info", endpoint_update_stream_info, methods=["POST"]),
        # Analytics REST API
        Route("/api/analytics/overview", endpoint_analytics_overview, methods=["GET"]),
        Route(
            "/api/analytics/chat_activity",
            endpoint_analytics_chat_activity,
            methods=["GET"],
        ),
        Route(
            "/api/analytics/top_chatters",
            endpoint_analytics_top_chatters,
            methods=["GET"],
        ),
        Route(
            "/api/analytics/followers_growth",
            endpoint_analytics_followers_growth,
            methods=["GET"],
        ),
        Route(
            "/api/analytics/viewers_timeline",
            endpoint_analytics_viewers_timeline,
            methods=["GET"],
        ),
        Route(
            "/api/analytics/stream_events",
            endpoint_analytics_stream_events,
            methods=["GET"],
        ),
        Route(
            "/api/analytics/stream_sessions",
            endpoint_analytics_stream_sessions,
            methods=["GET"],
        ),
        Route("/api/analytics/messages", endpoint_analytics_messages, methods=["GET"]),
        Route(
            "/api/analytics/followers_events",
            endpoint_analytics_followers_events,
            methods=["GET"],
        ),
        # Bundle y recursos estáticos servidos desde dist/ (compilado por Vite)
        Mount(
            "/static",
            SmartCacheStaticFiles(),
            name="static",
        ),
        Route("/api/{path:path}", unknown_api, methods=["GET", "POST"]),
        # Cada vista tiene su dirección (/chat, /analiticas...): al abrirla o
        # recargarla, el servidor entrega la app y ella muestra la vista.
        Route("/{path:path}", view_page),
    ]

    @asynccontextmanager
    async def lifespan(app_instance: Starlette) -> AsyncGenerator[None]:
        task = asyncio.create_task(_watch_frontend(ws_manager)) if IS_DEV else None
        try:
            yield
        finally:
            if task is not None:
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task
            await ws_manager.close_all()

    app = Starlette(
        routes=routes,
        lifespan=lifespan,
        exception_handlers={
            BotUnavailableError: handle_bot_unavailable,
            NotFoundError: handle_not_found,
            AccessError: handle_access_error,
            AuditUnavailableError: handle_audit_unavailable,
            VisitError: handle_visit_error,
        },
        middleware=[
            Middleware(Gate, services=services),
            Middleware(GZipMiddleware, minimum_size=500, compresslevel=5),
        ],
    )

    # Inyectar dependencias via app.state
    app.state.runtimes = runtimes
    app.state.services = services
    app.state.ws_manager = ws_manager

    LOGGER.info("Servidor web disponible en http://%s:%d", WEB_HOST, WEB_PORT)
    return app


async def _rebuild_vite_bundle() -> bool:
    """Ejecuta `pnpm run build` de forma asíncrona cuando cambian archivos en dev."""
    pnpm_bin = shutil.which("pnpm")
    if not pnpm_bin:
        return True
    try:
        proc = await asyncio.create_subprocess_exec(
            pnpm_bin,
            "run",
            "build",
            cwd=str(PROJECT_ROOT),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        _stdout, stderr = await proc.communicate()
        if proc.returncode != 0:
            LOGGER.error(
                "Error al recompilar con Vite: %s",
                stderr.decode("utf-8", errors="replace"),
            )
            return False
        return True
    except Exception:
        LOGGER.exception("Error ejecutando build de Vite en segundo plano")
        return False


async def _watch_frontend(ws_manager: WebSocketManager) -> None:
    """Vigila frontend/ en desarrollo, recompila con Vite y emite live reload."""
    try:
        from watchfiles import awatch
    except ImportError:
        LOGGER.debug("watchfiles no disponible; live reload desactivado")
        return

    if not FRONTEND_DIR.exists():
        LOGGER.debug("Sin código de la interfaz en %s; live reload off", FRONTEND_DIR)
        return

    LOGGER.info("Live reload + Vite build activo: vigilando %s", FRONTEND_DIR)
    try:
        async for changes in awatch(FRONTEND_DIR):
            LOGGER.info(
                "Cambios detectados en frontend (%d). Recompilando con Vite...",
                len(changes),
            )
            if await _rebuild_vite_bundle():
                await ws_manager.broadcast_dev_reload()
    except asyncio.CancelledError:
        pass
    except Exception:
        LOGGER.exception("Error al vigilar el código de la interfaz")
