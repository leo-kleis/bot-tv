"""Servidor que solo instala. Se cierra al terminar, y en su lugar abre la app."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING

import asyncpg
from starlette.applications import Starlette
from starlette.background import BackgroundTask
from starlette.requests import HTTPConnection, Request
from starlette.responses import JSONResponse, RedirectResponse, Response
from starlette.routing import Mount, Route
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from bot_tv.accounts import (
    INVALID_EMAIL_MSG,
    AccessError,
    OpenedKeys,
    SignInMethod,
    is_allowed_email,
)
from bot_tv.audit import Action, AuditUnavailableError
from bot_tv.config import (
    ServerConfig,
    ServerConfigError,
    SettingName,
    Vault,
    init_vault,
    new_master_key,
    parse_master_key,
    save_server_config,
)
from bot_tv.database import DatabaseConnectionError, init_pg_pool
from bot_tv.install.code import InstallCode, asks_code
from bot_tv.install.stage import (
    OutdatedDatabaseError,
    Stage,
    create_tables,
    find_stage,
    is_empty,
)
from bot_tv.services import Services, audit_folder_for, create_services
from bot_tv.web.api.helpers import (
    _err,
    _get_str,
    _ok,
    _parse_body,
    handle_access_error,
    handle_audit_unavailable,
)
from bot_tv.web.api.session import (
    PRIVACY_VERSION,
    request_origin,
)
from bot_tv.web.files import SmartCacheStaticFiles, revalidated_file
from bot_tv.web.gate import (
    HEALTH_PATH,
    INSTALL_API_PATH,
    INSTALL_PATH,
    install_cookie,
    is_local,
    is_same_machine,
    protect_response,
    refuse,
    save_keys,
    set_cookie,
    visitor_of,
)

if TYPE_CHECKING:
    from uuid import UUID

    import uvicorn

LOGGER = logging.getLogger(__name__)

# El primero de los pasos que se hacen ya con la cuenta.
FIRST_OWNER_STEP = "save_key"
_INSTALL_COOKIE_SECONDS = 24 * 60 * 60
_CLOSE_DELAY_SECONDS = 0.3

WRONG_CODE_MSG = "El código no coincide, o ya se usó en otro navegador."
NO_CODE_MSG = "Falta el código del servidor. Recarga la página para escribirlo."
OTHER_STEP_MSG = "Ese paso ya está hecho. Recarga la página."
OUTDATED_MSG = (
    "Esa base tiene datos de una versión anterior. Actualízala con "
    "`pnpm prisma:deploy` y vuelve a intentarlo."
)
NO_TABLES_MSG = (
    "No se pudieron crear las tablas. Revisa que la dirección permita modificar la "
    "base."
)
WRONG_KEY_MSG = "Esa clave no abre los datos de esta base."


type Handler = Callable[[Request], Awaitable[Response]]


@dataclass(slots=True)
class _Installation:
    """Lo que se sabe hasta ahora."""

    # None si no se pide: la red local.
    code: InstallCode | None
    config: ServerConfig | None
    stage: Stage
    server: uvicorn.Server | None = None
    is_done: bool = False

    def is_unlocked(self, key: str | None) -> bool:
        return self.code is None or self.code.opens(key)

    def require_config(self) -> ServerConfig:
        if self.config is None:
            raise RuntimeError("Este paso va después del de la base de datos.")
        return self.config


class _InstallGate:
    """Solo deja ver la instalación. Si se pide un código, la hace quien lo escribió."""

    def __init__(self, app: ASGIApp, installation: _Installation) -> None:
        self._app = app
        self._installation = installation

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "websocket":
            await receive()
            await send({"type": "websocket.close"})
            return
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return

        async def send_protected(message: Message) -> None:
            protect_response(message, scope)
            await send(message)

        response = refuse(scope, None) or self._check_code(scope)
        await (response or self._app)(scope, receive, send_protected)

    def _check_code(self, scope: Scope) -> Response | None:
        path = scope["path"]
        is_step = path.startswith(f"{INSTALL_API_PATH}/")
        needs_code = is_step and path != f"{INSTALL_API_PATH}/code"
        if not needs_code or self._installation.is_unlocked(_read_key(scope)):
            return None
        return JSONResponse({"ok": False, "error": NO_CODE_MSG, "code": "no_code"}, 401)


def _read_key(scope: Scope) -> str | None:
    return HTTPConnection(scope).cookies.get(install_cookie(scope))


def create_install_app(installation: _Installation) -> Starlette:
    """La app mientras no está instalada: una pantalla y sus pasos."""

    def only_at(stage: Stage, handler: Handler) -> Handler:
        """Cada paso, solo cuando le toca y de a uno a la vez."""

        async def guarded(request: Request) -> Response:
            async with lock:
                if installation.stage is not stage or installation.is_done:
                    return _err(OTHER_STEP_MSG, status=409)
                return await handler(request)

        return guarded

    async def get_state(request: Request) -> Response:
        is_unlocked = installation.is_unlocked(_read_key(request.scope))
        file = installation.code.file if installation.code else None
        return _ok(
            {
                "step": installation.stage if is_unlocked else "code",
                # La ruta completa dice el nombre de usuario: solo a este equipo.
                "code_file": str(file)
                if file and is_same_machine(request.scope)
                else None,
                "has_code_file": file is not None,
                "asks_code": installation.code is not None,
            }
        )

    async def post_code(request: Request) -> Response:
        if installation.code is None:
            return _err(OTHER_STEP_MSG, status=409)
        body = await _parse_body(request)
        key = await installation.code.redeem(_get_str(body, "code"))
        if key is None:
            return _err(WRONG_CODE_MSG)
        response = _ok({"step": installation.stage})
        set_cookie(
            response,
            request.scope,
            install_cookie(request.scope),
            key,
            _INSTALL_COOKIE_SECONDS,
        )
        return response

    async def post_database(request: Request) -> Response:
        body = await _parse_body(request)
        config = ServerConfig(_get_str(body, "url"), new_master_key())
        pool = await init_pg_pool(config.database_url)
        try:
            if await is_empty(pool) and not await create_tables(config):
                return _err(NO_TABLES_MSG)
            stage = await find_stage(pool, Vault(config.master_key))
        except OutdatedDatabaseError:
            return _err(OUTDATED_MSG)
        finally:
            await pool.close()
        # Con otra clave se guarda recién cuando se escriba la que corresponde.
        if stage is not Stage.MASTER_KEY:
            save_server_config(config)
        installation.config, installation.stage = config, stage
        return _ok({"step": stage})

    async def post_master_key(request: Request) -> Response:
        """Una base que ya se usaba: la clave de la copia que se guardó."""
        config = installation.require_config()
        body = await _parse_body(request)
        master_key = parse_master_key(_get_str(body, "master_key"))
        config = ServerConfig(config.database_url, master_key)
        pool = await init_pg_pool(config.database_url)
        try:
            stage = await find_stage(pool, Vault(master_key))
        finally:
            await pool.close()
        if stage is Stage.MASTER_KEY:
            return _err(WRONG_KEY_MSG)
        save_server_config(config)
        installation.config, installation.stage = config, stage
        if stage is Stage.DONE:
            return _finish(_ok({"step": stage}))
        return _ok({"step": stage})

    async def post_owner(request: Request) -> Response:
        config = installation.require_config()
        body = await _parse_body(request)
        email, password = _get_str(body, "email"), body.get("password")
        if not is_allowed_email(email):
            return _err(INVALID_EMAIL_MSG)
        opened = await _create_owner(
            config,
            request,
            email,
            password if isinstance(password, str) else "",
        )
        if opened is None:
            # Ya hay quien administre, quizás de un intento que se cortó: sigue la app.
            return _finish(_err(OTHER_STEP_MSG, status=409))
        response = _finish(_ok({"step": FIRST_OWNER_STEP}))
        save_keys(response, request.scope, opened)
        return response

    def _finish(response: Response) -> Response:
        """Cierra este servidor después de responder: sigue la app."""
        installation.is_done = True

        async def close() -> None:
            await asyncio.sleep(_CLOSE_DELAY_SECONDS)
            if installation.server:
                installation.server.should_exit = True

        response.background = BackgroundTask(close)
        return response

    async def health(request: Request) -> Response:
        return JSONResponse({"ok": True, "status": "installing"})

    async def to_install(request: Request) -> Response:
        return RedirectResponse(INSTALL_PATH, 303, {"Cache-Control": "no-store"})

    lock = asyncio.Lock()
    app = Starlette(
        routes=[
            Route(HEALTH_PATH, health),
            Route(INSTALL_PATH, revalidated_file("index.html")),
            Route("/sw.js", revalidated_file("sw.js")),
            Route("/manifest.json", revalidated_file("manifest.json")),
            Mount("/static", SmartCacheStaticFiles()),
            Route(INSTALL_API_PATH, get_state, methods=["GET"]),
            Route(f"{INSTALL_API_PATH}/code", post_code, methods=["POST"]),
            Route(
                f"{INSTALL_API_PATH}/database",
                only_at(Stage.DATABASE, post_database),
                methods=["POST"],
            ),
            Route(
                f"{INSTALL_API_PATH}/master-key",
                only_at(Stage.MASTER_KEY, post_master_key),
                methods=["POST"],
            ),
            Route(
                f"{INSTALL_API_PATH}/owner",
                only_at(Stage.OWNER, post_owner),
                methods=["POST"],
            ),
            Route("/{path:path}", to_install),
        ],
        exception_handlers={
            AccessError: handle_access_error,
            AuditUnavailableError: handle_audit_unavailable,
            DatabaseConnectionError: _tell,
            ServerConfigError: _tell,
        },
    )
    app.add_middleware(_InstallGate, installation=installation)
    return app


async def _tell(request: Request, exc: Exception) -> JSONResponse:
    """Errores cuyo mensaje ya es para mostrar."""
    return _err(str(exc))


async def _create_owner(
    config: ServerConfig, request: Request, email: str, password: str
) -> OpenedKeys | None:
    """Crea la cuenta de quien administra, y entra con ella. None si ya hay una."""
    vault = init_vault(config.master_key)
    pool = await init_pg_pool(config.database_url)
    try:
        folder = audit_folder_for(config.database_url)
        services = await create_services(pool, vault, folder)
        try:
            return await _register_owner(services, request, email, password)
        finally:
            await services.close()
    finally:
        await pool.close()


async def _register_owner(
    services: Services, request: Request, email: str, password: str
) -> OpenedKeys | None:
    visitor = visitor_of(request, services.keys)
    await services.passwords.check(password, email)
    password_hash = await services.passwords.hash(password)
    name = email.partition("@")[0]
    async with services.audit.action(visitor.as_actor(), Action.INSTALL) as step:
        if await services.accounts.get_owner():
            step.refuse("already_installed")
            return None
        # Antes que la cuenta: con ella la app ya abre, y sin esto se saltaría los pasos
        # que faltan.
        await services.settings.save(
            {
                SettingName.PUBLIC_URL: _address_for_links(request),
                SettingName.INSTALL_STEP: FIRST_OWNER_STEP,
            }
        )
        try:
            owner = await services.accounts.create_account(
                email, name, password_hash, PRIVACY_VERSION, invite=None
            )
        except asyncpg.UniqueViolationError:
            owner = None
        if owner is None:
            step.refuse("already_installed")
            return None
        step.detail["account"] = owner.number
        await _keep_what_was_there(services, owner.id)
    return await services.access.enter(owner, visitor, SignInMethod.INSTALL)


def _address_for_links(request: Request) -> str:
    """Con qué dirección abren la app los enlaces de los correos.

    Este equipo tiene varios nombres, y para el navegador son sitios distintos: con otro
    no servirían la sesión ni las llaves de acceso, que solo funcionan en `localhost`.
    """
    if not is_local(request.scope):
        return request_origin(request)
    port = f":{request.url.port}" if request.url.port else ""
    return f"{request.url.scheme}://localhost{port}"


async def _keep_what_was_there(services: Services, owner_id: UUID) -> None:
    """Las cuentas de Twitch de antes, con su canal, pasan a quien administra."""
    await services.tokens.convert_legacy_tokens()
    await services.tokens.adopt_legacy_accounts(owner_id)


async def run_installer(
    config: ServerConfig | None,
    stage: Stage,
    create_server: Callable[[ASGIApp], uvicorn.Server],
) -> ServerConfig | None:
    """Atiende la instalación. Retorna la configuración, o None si se cerró antes."""
    code = InstallCode() if asks_code() else None
    installation = _Installation(code, config, stage)
    installation.server = create_server(create_install_app(installation))
    if code and code.file:
        LOGGER.warning("Falta instalar la app. El código está en %s", code.file)
    else:
        LOGGER.warning("Falta instalar la app: ábrela en el navegador.")
    try:
        await installation.server.serve()
    finally:
        if code:
            code.forget()
    return installation.config if installation.is_done else None
