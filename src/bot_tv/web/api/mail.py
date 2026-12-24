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
    get_actor,
    get_services,
    owner_only,
    save_attempt,
)
from bot_tv.web.api.install import MISSING_FIELDS_MSG, while_installing
from bot_tv.web.api.session import request_origin
from bot_tv.web.gate import (
    GOOGLE_CALLBACK_PATH,
    INSTALL_PATH,
    find_session,
    get_session,
)

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

    from bot_tv.audit.events import DetailValue
    from bot_tv.config import MailAccount

ATTEMPT_COOKIE = "bot_tv_google"
# Otro nombre que el del retorno de Twitch: a esa sección se vuelve de los dos.
RESULT_PARAM = "google"
# Sección de Administración donde se cambia la cuenta que envía.
MAIL_SETTINGS_PATH = "/administracion/servidor"


@while_installing
async def endpoint_connect_mail(request: Request) -> Response:
    """Dirección de Google a la que hay que ir para dar el permiso.

    Con las dos claves del proyecto las guarda antes; sin ellas, usa las que ya están.
    """
    # Por ahí salen los enlaces que dan acceso a la cuenta.
    require_confirmed(get_session(request))
    saved = get_services(request).settings.google_app
    typed, is_incomplete = await _read_app(request)
    if typed:
        await _save_app(request, typed)
    app = typed or saved
    if app is None or is_incomplete:
        return _err(MISSING_FIELDS_MSG)
    return _go_to_google(request, app, INSTALL_PATH)


@owner_only
async def endpoint_change_mail(request: Request) -> Response:
    """Lo mismo, con la app ya instalada.

    Las claves nuevas no se guardan todavía: los correos siguen saliendo de la cuenta de
    siempre hasta que la nueva envíe.
    """
    require_confirmed(get_session(request))
    change = get_services(request).mail_change
    typed, is_incomplete = await _read_app(request)
    if is_incomplete:
        return _err(MISSING_FIELDS_MSG)
    change.begin(typed)
    if change.app is None:
        return _err(MISSING_FIELDS_MSG)
    return _go_to_google(request, change.app, MAIL_SETTINGS_PATH)


async def _read_app(request: Request) -> tuple[GoogleApp | None, bool]:
    """Las claves que se escribieron, si se escribieron, y si falta una de las dos."""
    body = await _parse_body(request)
    app = GoogleApp(_get_str(body, "client_id"), _get_str(body, "client_secret"))
    if app.client_id and app.client_secret:
        return app, False
    return None, bool(app.client_id or app.client_secret)


def _go_to_google(request: Request, app: GoogleApp, return_to: str) -> Response:
    redirect_uri = request_origin(request) + GOOGLE_CALLBACK_PATH
    session_id = str(get_session(request).id)
    attempt = GoogleAttempt(redirect_uri, session_id, app.client_id, return_to)
    response = _ok({"url": attempt.authorize_url(app)})
    save_attempt(
        request, response, ATTEMPT_COOKIE, attempt.seal(), GOOGLE_CALLBACK_PATH
    )
    return response


async def _save_app(request: Request, app: GoogleApp) -> None:
    settings, audit = get_services(request).settings, get_services(request).audit
    async with audit.action(
        get_actor(request), Action.CHANGE_SETTING, target="google_app"
    ):
        # El permiso que hubiera era para las claves anteriores.
        await settings.remove(SettingName.MAIL_ADDRESS, SettingName.MAIL_REFRESH_TOKEN)
        await settings.save(
            {
                SettingName.GOOGLE_CLIENT_ID: app.client_id,
                SettingName.GOOGLE_CLIENT_SECRET: app.client_secret,
            }
        )


async def endpoint_google_callback(request: Request) -> Response:
    """Retorno desde Google: guarda la cuenta que aceptó, o la prueba."""
    return_to = SIGN_IN_PATH
    try:
        attempt = GoogleAttempt.open(request.cookies.get(ATTEMPT_COOKIE, ""))
        session = find_session(request)
        if session is not None:
            return_to = attempt.return_to
        result = await _finish(request, attempt, session)
    except GoogleError as e:
        result = e.result
    if return_to == SIGN_IN_PATH and find_session(request):
        # Venció, así que no se sabe de dónde venía.
        is_installing = get_services(request).settings.install_step is not None
        return_to = INSTALL_PATH if is_installing else MAIL_SETTINGS_PATH
    url = f"{return_to}?{urlencode({RESULT_PARAM: str(result)})}"
    response = RedirectResponse(url, 303, {"Cache-Control": "no-store"})
    # Cada intento sirve una vez, haya salido como haya salido.
    response.delete_cookie(ATTEMPT_COOKIE, path=GOOGLE_CALLBACK_PATH)
    return response


async def _finish(
    request: Request, attempt: GoogleAttempt, session: Session | None
) -> GoogleResult:
    services, params = get_services(request), request.query_params
    attempt.check_state(params.get("state", ""))
    if session is None or str(session.id) != attempt.session_id:
        raise GoogleError(GoogleResult.EXPIRED)
    if params.get("error") == "access_denied":
        raise GoogleError(GoogleResult.CANCELLED)
    is_installing = attempt.return_to == INSTALL_PATH
    app = services.settings.google_app if is_installing else services.mail_change.app
    code = params.get("code")
    if app is None or app.client_id != attempt.client_id:
        # El servidor se reinició, o se empezó otro cambio.
        raise GoogleError(GoogleResult.EXPIRED)
    if not code or not session.account.is_owner:
        raise GoogleError(GoogleResult.FAILED)
    account = await finish_connection(app, attempt, code)
    if is_installing:
        await _save_account(request, account)
        return GoogleResult.CONNECTED
    await services.mail_change.take(account)
    try:
        await _try_out(request)
    except MailError:
        return GoogleResult.NOT_SENDING
    return GoogleResult.CONNECTED


async def _try_out(request: Request) -> None:
    """Prueba la cuenta nueva. Si envía, queda; si no, falla con `MailError`."""
    services = get_services(request)
    change, previous = services.mail_change, services.settings.mail_account
    detail: dict[str, DetailValue] = {
        "address": mask_identifier(change.waiting_address or ""),
        "address_before": mask_identifier(previous.address) if previous else None,
    }
    async with services.audit.action(
        get_actor(request), Action.CHANGE_SETTING, target="mail", detail=detail
    ) as step:
        try:
            to = get_session(request).account.email
            await change.try_out(to, services.notices.sender_changed())
        except MailError as e:
            step.refuse(str(e))
            raise


async def _save_account(request: Request, account: MailAccount) -> None:
    services = get_services(request)
    previous = services.settings.mail_account
    async with services.audit.action(
        get_actor(request),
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


# ── Con la app instalada ───────────────────────────────────────────────────


@owner_only
async def endpoint_get_mail(request: Request) -> Response:
    """Desde dónde salen los correos, y el cambio que esté a medias. Sin claves."""
    services = get_services(request)
    settings, change = services.settings, services.mail_change
    account, app = settings.mail_account, settings.google_app
    return _ok(
        {
            "address": account.address if account else None,
            "client_id": app.client_id if app else None,
            "redirect_uri": request_origin(request) + GOOGLE_CALLBACK_PATH,
            "waiting_address": change.waiting_address,
            "waiting_error": change.error,
        }
    )


@owner_only
async def endpoint_try_mail(request: Request) -> Response:
    """Prueba la cuenta nueva, si hay una esperando, o la de siempre."""
    services, session = get_services(request), get_session(request)
    require_confirmed(session)
    try:
        if services.mail_change.waiting_address:
            await _try_out(request)
        else:
            await services.access.send_first_mail(session.account)
    except MailError as e:
        return _err(str(e))
    return _ok()


@owner_only
async def endpoint_discard_mail(request: Request) -> Response:
    """Deja el cambio a medias: todo sigue como estaba."""
    await get_services(request).mail_change.discard()
    return _ok()
