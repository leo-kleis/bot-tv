"""La cuenta de Gmail que envía los correos de la app."""

from __future__ import annotations

from typing import TYPE_CHECKING
from urllib.parse import urlencode

from starlette.responses import RedirectResponse

from bot_tv.accounts import Session, require_confirmed
from bot_tv.accounts.access import mask_identifier
from bot_tv.accounts.notices import SIGN_IN_PATH
from bot_tv.audit import Action
from bot_tv.auth.google import (
    GoogleAttempt,
    GoogleError,
    GoogleResult,
    finish_connection,
    revoke,
)
from bot_tv.config import GoogleApp, SettingName
from bot_tv.mail import MailError
from bot_tv.web.api.helpers import (
    _err,
    _get_str,
    _ok,
    _parse_body,
    get_services,
    save_attempt,
)
from bot_tv.web.api.install import MISSING_FIELDS_MSG, while_installing
from bot_tv.web.api.session import request_origin
from bot_tv.web.gate import (
    GOOGLE_CALLBACK_PATH,
    INSTALL_PATH,
    find_session,
    get_session,
    get_visitor,
)

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

    from bot_tv.config import MailAccount

ATTEMPT_COOKIE = "bot_tv_google"
RESULT_PARAM = "resultado"


@while_installing
async def endpoint_connect_mail(request: Request) -> Response:
    """Dirección de Google a la que hay que ir para dar el permiso.

    Con las dos claves del proyecto las guarda antes; sin ellas, usa las que ya están.
    """
    services, session = get_services(request), get_session(request)
    # Por ahí salen los enlaces que dan acceso a la cuenta.
    require_confirmed(session)
    body = await _parse_body(request)
    app = GoogleApp(_get_str(body, "client_id"), _get_str(body, "client_secret"))
    if app.client_id and app.client_secret:
        await _save_app(request, app)
    elif app.client_id or app.client_secret or services.settings.google_app is None:
        return _err(MISSING_FIELDS_MSG)
    else:
        app = services.settings.google_app
    redirect_uri = request_origin(request) + GOOGLE_CALLBACK_PATH
    attempt = GoogleAttempt(redirect_uri, str(session.id))
    response = _ok({"url": attempt.authorize_url(app)})
    save_attempt(
        request, response, ATTEMPT_COOKIE, attempt.seal(), GOOGLE_CALLBACK_PATH
    )
    return response


async def _save_app(request: Request, app: GoogleApp) -> None:
    services, session = get_services(request), get_session(request)
    actor = get_visitor(request, services).as_actor(session.account, session.id)
    async with services.audit.action(actor, Action.CHANGE_SETTING, target="google_app"):
        # El permiso que hubiera era para las claves anteriores.
        await services.settings.remove(
            SettingName.MAIL_ADDRESS, SettingName.MAIL_REFRESH_TOKEN
        )
        await services.settings.save(
            {
                SettingName.GOOGLE_CLIENT_ID: app.client_id,
                SettingName.GOOGLE_CLIENT_SECRET: app.client_secret,
            }
        )


async def endpoint_google_callback(request: Request) -> Response:
    """Retorno desde Google: guarda la cuenta que aceptó."""
    try:
        await _finish(request)
        result = GoogleResult.CONNECTED
    except GoogleError as e:
        result = e.result
    # Sin la entrada no hay instalación a la que volver.
    path = INSTALL_PATH if find_session(request) else SIGN_IN_PATH
    url = f"{path}?{urlencode({RESULT_PARAM: str(result)})}"
    response = RedirectResponse(url, 303, {"Cache-Control": "no-store"})
    # Cada intento sirve una vez, haya salido como haya salido.
    response.delete_cookie(ATTEMPT_COOKIE, path=GOOGLE_CALLBACK_PATH)
    return response


async def _finish(request: Request) -> None:
    services, params = get_services(request), request.query_params
    attempt = GoogleAttempt.open(request.cookies.get(ATTEMPT_COOKIE, ""))
    attempt.check_state(params.get("state", ""))
    session = find_session(request)
    if session is None or str(session.id) != attempt.session_id:
        raise GoogleError(GoogleResult.EXPIRED)
    if params.get("error") == "access_denied":
        raise GoogleError(GoogleResult.CANCELLED)
    app, code = services.settings.google_app, params.get("code")
    if app is None or not code or not session.account.is_owner:
        raise GoogleError(GoogleResult.FAILED)
    account = await finish_connection(app, attempt, code)
    await _save_account(request, session, account)


async def _save_account(
    request: Request, session: Session, account: MailAccount
) -> None:
    services = get_services(request)
    previous = services.settings.mail_account
    actor = get_visitor(request, services).as_actor(session.account, session.id)
    async with services.audit.action(
        actor,
        Action.CHANGE_SETTING,
        target="mail",
        detail={"address": mask_identifier(account.address)},
    ):
        await services.settings.save(
            {
                SettingName.MAIL_ADDRESS: account.address,
                SettingName.MAIL_REFRESH_TOKEN: account.refresh_token,
            }
        )
    # Con la misma cuenta no: Google retiraría también el permiso nuevo.
    if previous and previous.address != account.address:
        await revoke(previous)


@while_installing
async def endpoint_test_mail(request: Request) -> Response:
    """Envía una prueba, que además confirma el correo de quien administra."""
    services, session = get_services(request), get_session(request)
    try:
        await services.access.send_first_mail(session.account)
    except MailError as e:
        return _err(str(e))
    return _ok()
