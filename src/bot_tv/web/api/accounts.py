"""Endpoints de Configuración: cuentas de Twitch y estado del bot."""

from __future__ import annotations

import contextlib
import logging
from typing import TYPE_CHECKING
from urllib.parse import urlencode

from starlette.background import BackgroundTask
from starlette.responses import JSONResponse, RedirectResponse

from bot_tv.auth import (
    ROLE_LABELS,
    AccountRole,
    AccountRoleConflictError,
    SessionExpiredError,
)
from bot_tv.auth.twitch_login import (
    ATTEMPT_LIFETIME_SECONDS,
    LoginAttempt,
    LoginError,
    LoginResult,
    LoginTokens,
    finish_login,
    revoke,
)
from bot_tv.events import BotState
from bot_tv.runtime import APP_CREDENTIALS_MISSING_MSG, BotRuntime
from bot_tv.utils.env import IS_PRODUCTION, WEB_ACCESS_TOKEN
from bot_tv.web.api.helpers import _err, _ok, get_runtime

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

LOGGER = logging.getLogger(__name__)

CALLBACK_PATH = "/api/auth/twitch/callback"
SETTINGS_PATH = "/configuracion"
ATTEMPT_COOKIE = "bot_tv_login"
OPEN_PANEL_MSG = (
    "Define WEB_ACCESS_TOKEN en el servidor para poder cambiar las cuentas: sin esa "
    "clave, cualquiera con la dirección podría hacerlo."
)


def _redirect_uri(request: Request) -> str:
    """Dirección de retorno, según cómo se abrió la app. El middleware validó Host."""
    return f"{request.url.scheme}://{request.url.netloc}{CALLBACK_PATH}"


def _blocked_reason(runtime: BotRuntime) -> str | None:
    """Por qué no se pueden cambiar las cuentas en este servidor."""
    if runtime.settings.twitch_app is None:
        return APP_CREDENTIALS_MISSING_MSG
    if IS_PRODUCTION and not WEB_ACCESS_TOKEN.strip():
        return OPEN_PANEL_MSG
    return None


def _requested_role(request: Request) -> AccountRole | None:
    role = request.path_params["role"]
    return AccountRole(role) if role in set(AccountRole) else None


async def endpoint_get_accounts(request: Request) -> Response:
    """Cuentas conectadas, estado del bot y datos de la aplicación de Twitch."""
    runtime = get_runtime(request)
    accounts = await runtime.token_repo.get_accounts()
    items = []
    for role in AccountRole:
        account = accounts.get(role)
        items.append(
            {
                "role": role,
                "user_id": account.user_id if account else None,
                "username": account.username if account else None,
                "connected_at": account.connected_at if account else None,
                "missing_scopes": account.missing_scopes if account else [],
                "is_expired": account is not None and runtime.is_expired(account),
            }
        )
    return _ok(
        {
            "accounts": items,
            "bot": {"state": runtime.status.state, "message": runtime.status.message},
            "redirect_uri": _redirect_uri(request),
            "blocked_reason": _blocked_reason(runtime),
        }
    )


async def endpoint_connect_account(request: Request) -> Response:
    """Prepara la ida a Twitch y retorna la dirección a la que hay que ir."""
    role = _requested_role(request)
    if role is None:
        return _err("Cuenta desconocida.", status=404)
    runtime = get_runtime(request)
    twitch_app = runtime.settings.twitch_app
    if (reason := _blocked_reason(runtime)) or twitch_app is None:
        return _err(reason or APP_CREDENTIALS_MISSING_MSG, status=403)

    attempt = LoginAttempt.create(role, _redirect_uri(request))
    response = _ok({"url": attempt.authorize_url(twitch_app)})
    response.set_cookie(
        ATTEMPT_COOKIE,
        attempt.seal(),
        max_age=ATTEMPT_LIFETIME_SECONDS,
        path=CALLBACK_PATH,
        httponly=True,
        secure=request.url.scheme == "https",
        # Con "strict" no volvería: el retorno llega desde el sitio de Twitch.
        samesite="lax",
    )
    return response


def _back_to_settings(
    role: AccountRole | None,
    result: LoginResult,
    background: BackgroundTask | None = None,
) -> Response:
    query = {"resultado": str(result), **({"cuenta": str(role)} if role else {})}
    response = RedirectResponse(
        f"{SETTINGS_PATH}?{urlencode(query)}",
        status_code=303,
        headers={"Cache-Control": "no-store"},
        background=background,
    )
    # Cada intento sirve una vez, haya salido como haya salido.
    response.delete_cookie(ATTEMPT_COOKIE, path=CALLBACK_PATH)
    return response


async def _save_profile(runtime: BotRuntime, issued: LoginTokens) -> None:
    """Guarda nombre y foto, para mostrarlos aunque el bot no haya arrancado."""
    account = issued.account
    users = runtime.user_repo
    await users.upsert_user(account.user_id, account.username, issued.display_name)
    if issued.profile_image_url:
        await users.set_profile_image_url(account.user_id, issued.profile_image_url)


async def endpoint_twitch_callback(request: Request) -> Response:
    """Retorno desde Twitch: conecta la cuenta y vuelve a Configuración."""
    runtime = get_runtime(request)
    params = request.query_params
    role: AccountRole | None = None
    twitch_app = runtime.settings.twitch_app
    try:
        if _blocked_reason(runtime) or twitch_app is None:
            raise LoginError(LoginResult.FAILED)
        attempt = LoginAttempt.open(request.cookies.get(ATTEMPT_COOKIE, ""))
        role = attempt.role
        attempt.check_state(params.get("state", ""))
        if params.get("error") == "access_denied":
            raise LoginError(LoginResult.CANCELLED)
        if "error" in params or not params.get("code"):
            LOGGER.error("Twitch no completó el inicio de sesión.")
            raise LoginError(LoginResult.FAILED)
        issued = await finish_login(twitch_app, attempt, params["code"])
        try:
            await runtime.token_repo.save_account(
                issued.account, issued.token, issued.refresh
            )
        except AccountRoleConflictError:
            raise LoginError(LoginResult.SAME_ACCOUNT) from None
    except LoginError as e:
        return _back_to_settings(role, e.result)

    await _save_profile(runtime, issued)
    LOGGER.info("Cuenta %s conectada: %s", ROLE_LABELS[role], issued.account.username)
    runtime.expired_roles.discard(role)
    return _back_to_settings(
        role, LoginResult.CONNECTED, BackgroundTask(runtime.restart)
    )


async def endpoint_disconnect_account(request: Request) -> Response:
    """Detiene el bot, retira el permiso en Twitch y olvida la cuenta."""
    role = _requested_role(request)
    if role is None:
        return _err("Cuenta desconocida.", status=404)
    runtime = get_runtime(request)
    twitch_app = runtime.settings.twitch_app
    if (reason := _blocked_reason(runtime)) or twitch_app is None:
        return _err(reason or APP_CREDENTIALS_MISSING_MSG, status=403)

    # Al salir, el inicio deja dicho en el estado qué falta conectar.
    async with runtime.stopped():
        # Si ya no se pueden descifrar los tokens, no hay con qué retirar el permiso.
        with contextlib.suppress(SessionExpiredError):
            credentials = await runtime.token_repo.get_credentials(role)
            if credentials is not None:
                await revoke(twitch_app, credentials.token)
        await runtime.token_repo.delete_account(role)
        runtime.expired_roles.discard(role)
    LOGGER.info("Cuenta %s desconectada.", ROLE_LABELS[role])
    return _ok()


async def endpoint_start_bot(request: Request) -> JSONResponse:
    """Inicia el bot, o lo reintenta ya si esperaba para hacerlo."""
    runtime = get_runtime(request)
    if runtime.status.state not in (BotState.RUNNING, BotState.STARTING):
        await runtime.restart()
    return _ok()
