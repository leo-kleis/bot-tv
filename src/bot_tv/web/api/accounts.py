"""Cuentas de Twitch: vincularlas, entrar o confirmar con ellas, y estado del bot."""

from __future__ import annotations

import contextlib
import logging
from typing import TYPE_CHECKING
from urllib.parse import urlencode, urlsplit

from starlette.background import BackgroundTask
from starlette.responses import JSONResponse, RedirectResponse

from bot_tv.accounts import (
    AccessError,
    AccessProblem,
    Session,
    require_confirmed,
)
from bot_tv.accounts.notices import SIGN_IN_PATH
from bot_tv.audit import Action
from bot_tv.auth import (
    ROLE_LABELS,
    AccountRole,
    AccountRoleConflictError,
    SessionExpiredError,
    TwitchAccountTakenError,
)
from bot_tv.auth.twitch_login import (
    ATTEMPT_LIFETIME_SECONDS,
    LoginAttempt,
    LoginError,
    LoginResult,
    LoginTokens,
    LoginUse,
    finish_link,
    identify,
    revoke,
)
from bot_tv.events import BotState
from bot_tv.runtime import APP_CREDENTIALS_MISSING_MSG
from bot_tv.web.api.helpers import (
    _err,
    _get_str,
    _ok,
    _parse_body,
    get_runtime,
    get_services,
)
from bot_tv.web.api.session import request_origin
from bot_tv.web.gate import (
    CALLBACK_PATH,
    RETURN_PARAM,
    find_session,
    get_session,
    get_visitor,
    save_keys,
)

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

    from bot_tv.config import TwitchApp
    from bot_tv.runtime import BotRuntime

LOGGER = logging.getLogger(__name__)

SETTINGS_PATH = "/configuracion/twitch"
ATTEMPT_COOKIE = "bot_tv_login"


def _redirect_uri(request: Request) -> str:
    """Dirección de retorno, según cómo se abrió la app. `Gate` validó el nombre."""
    return request_origin(request) + CALLBACK_PATH


def _requested_role(request: Request) -> AccountRole | None:
    role = request.path_params["role"]
    return AccountRole(role) if role in set(AccountRole) else None


async def endpoint_get_accounts(request: Request) -> Response:
    """Cuentas conectadas, estado del bot y datos de la aplicación de Twitch."""
    services, runtime = get_services(request), get_runtime(request)
    accounts = await services.tokens.get_accounts(get_session(request).account.id)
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
    has_app = services.settings.twitch_app is not None
    return _ok(
        {
            "accounts": items,
            "bot": {"state": runtime.status.state, "message": runtime.status.message},
            "redirect_uri": _redirect_uri(request),
            "blocked_reason": None if has_app else APP_CREDENTIALS_MISSING_MSG,
        }
    )


# ── La ida a Twitch ────────────────────────────────────────────────────────


def _go_to_twitch(request: Request, attempt: LoginAttempt) -> Response:
    """Dirección de Twitch a la que hay que ir. El intento queda en una cookie."""
    twitch_app = get_services(request).settings.twitch_app
    if twitch_app is None:
        return _err(APP_CREDENTIALS_MISSING_MSG, status=503)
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


async def endpoint_connect_account(request: Request) -> Response:
    """Vincular una cuenta de Twitch, con los permisos de su rol."""
    role = _requested_role(request)
    if role is None:
        return _err("Cuenta desconocida.", status=404)
    session = get_session(request)
    require_confirmed(session)
    attempt = LoginAttempt(
        LoginUse.LINK,
        _redirect_uri(request),
        SETTINGS_PATH,
        session_id=str(session.id),
        role=role,
    )
    return _go_to_twitch(request, attempt)


async def endpoint_enter_with_twitch(request: Request) -> Response:
    """Entrar a la app con una cuenta de Twitch ya vinculada."""
    body = await _parse_body(request)
    attempt = LoginAttempt(
        LoginUse.ENTER,
        _redirect_uri(request),
        safe_return_path(_get_str(body, RETURN_PARAM)),
        asks_account=body.get("asks_account") is True,
    )
    return _go_to_twitch(request, attempt)


async def endpoint_confirm_with_twitch(request: Request) -> Response:
    """Demostrar de nuevo quién es, volviendo a pasar por Twitch."""
    body = await _parse_body(request)
    attempt = LoginAttempt(
        LoginUse.CONFIRM,
        _redirect_uri(request),
        safe_return_path(_get_str(body, RETURN_PARAM)),
        session_id=str(get_session(request).id),
    )
    return _go_to_twitch(request, attempt)


def safe_return_path(path: str) -> str:
    """Una vista de la app. Cualquier otra cosa, el inicio: nunca otro sitio."""
    parts = urlsplit(path)
    is_view = (
        path.startswith("/")
        and not path.startswith(("//", "/\\", "/api/"))
        and not parts.scheme
        and not parts.netloc
        and path.isprintable()
    )
    return parts.path if is_view else "/"


# ── El retorno ─────────────────────────────────────────────────────────────


async def endpoint_twitch_callback(request: Request) -> Response:
    """Retorno desde Twitch: termina lo que se había empezado."""
    attempt: LoginAttempt | None = None
    twitch_app = get_services(request).settings.twitch_app
    try:
        if twitch_app is None:
            raise LoginError(LoginResult.FAILED)
        attempt = LoginAttempt.open(request.cookies.get(ATTEMPT_COOKIE, ""))
        code = _read_code(request, attempt)
        match attempt.use:
            case LoginUse.ENTER:
                response = await _enter(request, twitch_app, attempt, code)
            case LoginUse.CONFIRM:
                response = await _confirm(request, twitch_app, attempt, code)
            case LoginUse.LINK:
                response = await _link(request, twitch_app, attempt, code)
    except LoginError as e:
        response = _go_back(request, attempt, e.result)
    # Cada intento sirve una vez, haya salido como haya salido.
    response.delete_cookie(ATTEMPT_COOKIE, path=CALLBACK_PATH)
    return response


def _read_code(request: Request, attempt: LoginAttempt) -> str:
    params = request.query_params
    attempt.check_state(params.get("state", ""))
    if params.get("error") == "access_denied":
        raise LoginError(LoginResult.CANCELLED)
    if "error" in params or not params.get("code"):
        LOGGER.error("Twitch no completó el inicio de sesión.")
        raise LoginError(LoginResult.FAILED)
    return params["code"]


def _redirect(path: str, query: dict[str, str] | None = None) -> RedirectResponse:
    url = f"{path}?{urlencode(query)}" if query else path
    return RedirectResponse(url, 303, {"Cache-Control": "no-store"})


def _go_back(
    request: Request, attempt: LoginAttempt | None, result: LoginResult
) -> RedirectResponse:
    """A la pantalla desde donde se fue, con el resultado."""
    query = {"resultado": str(result)}
    if attempt and attempt.role:
        query["cuenta"] = str(attempt.role)
    is_entering = attempt is not None and attempt.use is LoginUse.ENTER
    if is_entering or find_session(request) is None:
        if attempt and attempt.return_to != "/":
            query[RETURN_PARAM] = attempt.return_to
        return _redirect(SIGN_IN_PATH, query)
    return _redirect(attempt.return_to if attempt else SETTINGS_PATH, query)


def _own_session(request: Request, attempt: LoginAttempt) -> Session:
    """La entrada que empezó el intento. En otra cuenta, no se termina."""
    session = find_session(request)
    if session is None or str(session.id) != attempt.session_id:
        raise LoginError(LoginResult.EXPIRED)
    return session


async def _enter(
    request: Request, twitch_app: TwitchApp, attempt: LoginAttempt, code: str
) -> Response:
    services = get_services(request)
    twitch_id, username = await identify(twitch_app, attempt, code)
    try:
        opened = await services.access.sign_in_with_twitch(
            twitch_id, username, get_visitor(request, services)
        )
    except AccessError as e:
        is_unknown = e.problem is AccessProblem.TWITCH_NOT_LINKED
        result = LoginResult.NOT_LINKED if is_unknown else LoginResult.FAILED
        raise LoginError(result) from None
    if previous := find_session(request):
        await services.sessions.close(previous)
    response = _redirect(attempt.return_to)
    save_keys(response, request.scope, opened)
    return response


async def _confirm(
    request: Request, twitch_app: TwitchApp, attempt: LoginAttempt, code: str
) -> Response:
    services = get_services(request)
    session = _own_session(request, attempt)
    twitch_id, _ = await identify(twitch_app, attempt, code)
    try:
        await services.access.confirm_with_twitch(
            session, twitch_id, get_visitor(request, services)
        )
    except AccessError:
        raise LoginError(LoginResult.NOT_LINKED) from None
    return _go_back(request, attempt, LoginResult.CONFIRMED)


async def _link(
    request: Request, twitch_app: TwitchApp, attempt: LoginAttempt, code: str
) -> Response:
    # Primero la entrada: sin ella no se sabe de quién es el bot.
    session = _own_session(request, attempt)
    services, runtime = get_services(request), get_runtime(request)
    issued = await finish_link(twitch_app, attempt, code)
    account, role = issued.account, issued.account.role
    actor = get_visitor(request, services).as_actor(session.account, session.id)
    async with services.audit.action(
        actor, Action.LINK_TWITCH, target=account.username, detail={"role": role}
    ) as step:
        try:
            await services.tokens.save_account(
                session.account.id, account, issued.token, issued.refresh
            )
        except (AccountRoleConflictError, TwitchAccountTakenError) as e:
            is_taken = isinstance(e, TwitchAccountTakenError)
            result = LoginResult.TAKEN if is_taken else LoginResult.SAME_ACCOUNT
            step.refuse(result)
            raise LoginError(result) from None

    await _save_profile(runtime, issued)
    LOGGER.info("Cuenta %s conectada: %s", ROLE_LABELS[role], account.username)
    services.notices.twitch_linked(
        session.account.email, account.username, ROLE_LABELS[role]
    )
    runtime.expired_roles.discard(role)
    response = _go_back(request, attempt, LoginResult.CONNECTED)
    response.background = BackgroundTask(runtime.restart)
    return response


async def _save_profile(runtime: BotRuntime, issued: LoginTokens) -> None:
    """Guarda nombre y foto, para mostrarlos aunque el bot no haya arrancado."""
    account = issued.account
    users = runtime.user_repo
    await users.upsert_user(account.user_id, account.username, issued.display_name)
    if issued.profile_image_url:
        await users.set_profile_image_url(account.user_id, issued.profile_image_url)


# ── Desvincular, y el bot ──────────────────────────────────────────────────


async def endpoint_disconnect_account(request: Request) -> Response:
    """Detiene el bot, retira el permiso en Twitch y olvida la cuenta."""
    role = _requested_role(request)
    if role is None:
        return _err("Cuenta desconocida.", status=404)
    services, runtime = get_services(request), get_runtime(request)
    session = get_session(request)
    require_confirmed(session)
    await services.profile.require_another_way(session.account)
    twitch_app = services.settings.twitch_app
    account_id = session.account.id
    actor = get_visitor(request, services).as_actor(session.account, session.id)

    # Al salir, el inicio del bot deja dicho en el estado qué falta conectar.
    async with (
        services.audit.action(actor, Action.UNLINK_TWITCH, detail={"role": role}),
        runtime.stopped(),
    ):
        # Si ya no se pueden descifrar los tokens, no hay con qué retirar el permiso.
        with contextlib.suppress(SessionExpiredError):
            credentials = await services.tokens.get_credentials(account_id, role)
            if credentials is not None and twitch_app is not None:
                await revoke(twitch_app, credentials.token)
        await services.tokens.delete_account(account_id, role)
        runtime.expired_roles.discard(role)
    LOGGER.info("Cuenta %s desconectada.", ROLE_LABELS[role])
    services.notices.twitch_unlinked(session.account.email, ROLE_LABELS[role])
    return _ok()


async def endpoint_start_bot(request: Request) -> JSONResponse:
    """Inicia el bot, o lo reintenta ya si esperaba para hacerlo."""
    runtime = get_runtime(request)
    if runtime.status.state not in (BotState.RUNNING, BotState.STARTING):
        await runtime.restart()
    return _ok()
