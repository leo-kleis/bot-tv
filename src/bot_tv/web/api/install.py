"""Pasos de la instalación que se hacen ya con la cuenta de quien administra."""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from starlette.requests import Request
from starlette.responses import Response

from bot_tv.accounts import require_confirmed
from bot_tv.audit import Action, AuditEvent
from bot_tv.auth import AccountRole
from bot_tv.auth.twitch_login import accepts_app
from bot_tv.config import MailAccount, SettingName, TwitchApp, format_master_key
from bot_tv.mail import MailError
from bot_tv.web.api.helpers import (
    _err,
    _get_str,
    _ok,
    _parse_body,
    get_services,
    owner_only,
)
from bot_tv.web.api.session import is_email, request_origin
from bot_tv.web.gate import CALLBACK_PATH, get_session, get_visitor

STEPS = ("save_key", "twitch", "mail", "channel")

INSTALLED_MSG = "La app ya está instalada."
MISSING_FIELDS_MSG = "Completa los dos campos."
NO_TWITCH_APP_MSG = "Falta registrar la aplicación de Twitch."
UNKNOWN_APP_MSG = "Twitch no reconoce esos datos. Cópialos de nuevo."
INVALID_GMAIL_MSG = "Escribe la dirección de Gmail completa."

_KEY_FILE_TEXT = """Clave maestra de bot-tv

{key}

Abre todo lo que la app guarda cifrado. Se pide al instalar la app en otro equipo.
Guárdala fuera de este computador, y no la compartas con nadie.
"""

type Handler = Callable[[Request], Awaitable[Response]]


def while_installing(endpoint: Handler) -> Handler:
    """Solo para quien administra, y solo hasta terminar: después, no existe."""

    async def guarded(request: Request) -> Response:
        if get_services(request).settings.install_step is None:
            return _err(INSTALLED_MSG, status=404)
        return await endpoint(request)

    return owner_only(guarded)


@while_installing
async def endpoint_get_install(request: Request) -> Response:
    services = get_services(request)
    settings, account = services.settings, get_session(request).account
    app = settings.twitch_app
    linked = await services.tokens.get_accounts(account.id)
    channel = linked.get(AccountRole.BROADCASTER)
    return _ok(
        {
            "step": settings.install_step,
            "redirect_uri": request_origin(request) + CALLBACK_PATH,
            "client_id": app.client_id if app else None,
            "email": account.email,
            # Ya vinculado si venía de una versión anterior de la app.
            "channel": channel.username if channel else None,
            "has_mail": settings.mail_account is not None,
        }
    )


@while_installing
async def endpoint_next_step(request: Request) -> Response:
    """Da por hecho el paso actual. Después del último, la app queda instalada."""
    settings = get_services(request).settings
    step = settings.install_step
    if step == "twitch" and settings.twitch_app is None:
        return _err(NO_TWITCH_APP_MSG)
    # Dos clics seguidos en "Continuar" no deben saltarse un paso.
    body = await _parse_body(request)
    if step not in STEPS or _get_str(body, "from") != step:
        return _ok({"step": step})
    position = STEPS.index(step) + 1
    if position == len(STEPS):
        await settings.remove(SettingName.INSTALL_STEP)
        return _ok({"step": "done"})
    await settings.save({SettingName.INSTALL_STEP: STEPS[position]})
    return _ok({"step": STEPS[position]})


@while_installing
async def endpoint_copy_master_key(request: Request) -> Response:
    """La copia que se guarda fuera del servidor. Es la única vez que sale de él."""
    services, session = get_services(request), get_session(request)
    require_confirmed(session)
    actor = get_visitor(request, services).as_actor(session.account, session.id)
    await services.audit.record(AuditEvent(actor, Action.DOWNLOAD_MASTER_KEY))
    key = format_master_key(services.vault.master_key)
    return _ok({"text": _KEY_FILE_TEXT.format(key=key)})


@while_installing
async def endpoint_save_twitch_app(request: Request) -> Response:
    """Guarda la aplicación de Twitch, después de comprobar que existe."""
    services, session = get_services(request), get_session(request)
    require_confirmed(session)
    body = await _parse_body(request)
    app = TwitchApp(_get_str(body, "client_id"), _get_str(body, "client_secret"))
    if not app.client_id or not app.client_secret:
        return _err(MISSING_FIELDS_MSG)
    if not await accepts_app(app):
        return _err(UNKNOWN_APP_MSG)
    actor = get_visitor(request, services).as_actor(session.account, session.id)
    async with services.audit.action(actor, Action.CHANGE_SETTING, target="twitch_app"):
        await services.settings.save(
            {
                SettingName.TWITCH_CLIENT_ID: app.client_id,
                SettingName.TWITCH_CLIENT_SECRET: app.client_secret,
            }
        )
    return _ok()


@while_installing
async def endpoint_save_mail(request: Request) -> Response:
    """Envía una prueba, que además confirma el correo, y si sale guarda la cuenta."""
    services, session = get_services(request), get_session(request)
    # Por ahí salen los enlaces que dan acceso a la cuenta.
    require_confirmed(session)
    body = await _parse_body(request)
    # Google muestra la contraseña de aplicación en grupos separados por espacios.
    password = "".join(_get_str(body, "password").split())
    sender = MailAccount(_get_str(body, "address"), password)
    if not is_email(sender.address):
        return _err(INVALID_GMAIL_MSG)
    if not sender.password:
        return _err(MISSING_FIELDS_MSG)
    actor = get_visitor(request, services).as_actor(session.account, session.id)
    async with services.audit.action(
        actor, Action.CHANGE_SETTING, target="mail"
    ) as step:
        try:
            await services.access.send_first_mail(session.account, sender)
        except MailError as e:
            step.refuse("mail_failed")
            return _err(str(e))
        await services.settings.save(
            {
                SettingName.MAIL_ADDRESS: sender.address,
                SettingName.MAIL_PASSWORD: sender.password,
            }
        )
    return _ok()
