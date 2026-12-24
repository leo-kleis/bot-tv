"""Entrar y salir de la app, registrarse y recuperar la contraseña."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from starlette.background import BackgroundTask

from bot_tv.accounts import (
    INVALID_EMAIL_MSG,
    AccessError,
    AccessProblem,
    AppAccount,
    CodeRequested,
    KeyKind,
    OpenedKeys,
    Site,
    find_site,
    is_allowed_email,
    is_confirmed,
)
from bot_tv.auth import AccountRole
from bot_tv.web.api.helpers import (
    _err,
    _get_str,
    _ok,
    _parse_body,
    get_runtimes,
    get_services,
)
from bot_tv.web.gate import (
    find_session,
    forget_session,
    get_session,
    get_visitor,
    save_keys,
)

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

# La fecha que muestra la pantalla del aviso (frontend/src/lib/privacy.ts).
PRIVACY_VERSION = "2026-12-24"
NOT_ACCEPTED_MSG = "Para crear la cuenta hay que aceptar el aviso de privacidad."


def describe_account(account: AppAccount) -> dict[str, Any]:
    return {
        "email": account.email,
        "name": account.name,
        "is_owner": account.is_owner,
        "is_email_verified": account.is_email_verified,
    }


def request_origin(request: Request) -> str:
    return f"{request.url.scheme}://{request.url.netloc}"


def site_of(request: Request) -> Site:
    return find_site(request_origin(request), get_services(request).settings.public_url)


def _has_site(request: Request) -> bool:
    try:
        site_of(request)
    except AccessError:
        return False
    return True


async def respond_opened(request: Request, opened: OpenedKeys) -> Response:
    """Deja la entrada nueva en el navegador y cierra la que tenía."""
    if previous := find_session(request):
        await get_services(request).sessions.close(previous)
    response = _ok({"account": describe_account(opened.session.account)})
    save_keys(response, request.scope, opened)
    return response


async def endpoint_get_session(request: Request) -> Response:
    """Quién entró, y qué formas de entrar hay en esta dirección."""
    services = get_services(request)
    session = find_session(request)
    linked = await services.tokens.get_accounts(session.account.id) if session else {}
    picture_of = linked.get(AccountRole.BROADCASTER) or linked.get(AccountRole.BOT)
    return _ok(
        {
            "account": describe_account(session.account) if session else None,
            "twitch_id": picture_of.user_id if picture_of else None,
            # Quien administra termina la instalación antes de usar la app.
            "is_installing": session is not None
            and session.account.is_owner
            and services.settings.install_step is not None,
            "is_confirmed": session is not None and is_confirmed(session),
            "can_use_twitch": services.settings.twitch_app is not None,
            "can_use_passkey": _has_site(request),
            "can_recover": services.notices.can_send,
        }
    )


async def endpoint_get_privacy(request: Request) -> Response:
    """Lo que el aviso de privacidad dice de este servidor. Es público."""
    settings = get_services(request).settings
    return _ok(
        {
            "contact": settings.privacy_contact,
            "audit_days": settings.audit_retention.days,
            "log_days": settings.log_retention.days,
        }
    )


async def endpoint_sign_in(request: Request) -> Response:
    services = get_services(request)
    body = await _parse_body(request)
    password = body.get("password")
    result = await services.access.sign_in_with_password(
        _get_str(body, "identifier"),
        password if isinstance(password, str) else "",
        get_visitor(request, services),
    )
    if isinstance(result, CodeRequested):
        return _ok({"account": None, "code_key": result.key})
    return await respond_opened(request, result)


async def endpoint_sign_in_code(request: Request) -> Response:
    services = get_services(request)
    body = await _parse_body(request)
    opened = await services.access.sign_in_with_code(
        _get_str(body, "key"), _get_str(body, "code"), get_visitor(request, services)
    )
    return await respond_opened(request, opened)


async def endpoint_start_passkey(request: Request) -> Response:
    challenge = get_services(request).passkeys.start_using(site_of(request))
    return _ok({"options": challenge.options, "attempt": challenge.attempt})


async def endpoint_sign_in_passkey(request: Request) -> Response:
    services = get_services(request)
    body = await _parse_body(request)
    opened = await services.passkeys.sign_in(
        site_of(request),
        _get_str(body, "attempt"),
        get_credential(body),
        get_visitor(request, services),
    )
    return await respond_opened(request, opened)


def get_credential(body: dict[str, Any]) -> dict[str, Any]:
    credential = body.get("credential")
    return credential if isinstance(credential, dict) else {}


async def endpoint_sign_out(request: Request) -> Response:
    services = get_services(request)
    await services.access.sign_out(get_session(request), get_visitor(request, services))
    response = _ok()
    forget_session(response, request.scope)
    return response


async def endpoint_confirm(request: Request) -> Response:
    """Demuestra de nuevo quién es, con la contraseña o con una llave."""
    services = get_services(request)
    session, visitor = get_session(request), get_visitor(request, services)
    body = await _parse_body(request)
    if "credential" in body:
        await services.passkeys.confirm(
            session,
            site_of(request),
            _get_str(body, "attempt"),
            get_credential(body),
            visitor,
        )
    else:
        password = body.get("password")
        await services.access.confirm_with_password(
            session, password if isinstance(password, str) else "", visitor
        )
    return _ok()


async def endpoint_request_recovery(request: Request) -> Response:
    services = get_services(request)
    if not services.notices.can_send:
        raise AccessError(AccessProblem.NO_MAIL)
    body = await _parse_body(request)
    await services.access.request_recovery(
        _get_str(body, "identifier"), get_visitor(request, services)
    )
    return _ok()


async def endpoint_reset_password(request: Request) -> Response:
    services = get_services(request)
    body = await _parse_body(request)
    password = body.get("password")
    account = await services.access.reset_password(
        _get_str(body, "key"),
        password if isinstance(password, str) else "",
        get_visitor(request, services),
    )
    response = _ok()
    # Sus cuentas de Twitch se desconectaron: el bot no debe seguir con ellas.
    if runtime := get_runtimes(request).find(account.id):
        response.background = BackgroundTask(runtime.restart)
    return response


async def endpoint_get_invitation(request: Request) -> Response:
    """Si la invitación sirve, quién la hizo y para qué correo es."""
    services = get_services(request)
    body = await _parse_body(request)
    invitation = await services.access.get_invitation(_get_str(body, "key"))
    owner = await services.accounts.get_owner()
    return _ok(
        {
            "from": owner.name if owner else "",
            "expires_at": invitation.expires_at,
            "email": invitation.email,
        }
    )


async def endpoint_register(request: Request) -> Response:
    services = get_services(request)
    body = await _parse_body(request)
    email, password = _get_str(body, "email"), body.get("password")
    if not is_allowed_email(email):
        return _err(INVALID_EMAIL_MSG)
    if body.get("accepts_privacy") is not True:
        return _err(NOT_ACCEPTED_MSG)
    if not services.notices.can_send:
        raise AccessError(AccessProblem.NO_MAIL)
    await services.access.register(
        _get_str(body, "key"),
        email,
        password if isinstance(password, str) else "",
        privacy_version=PRIVACY_VERSION,
        visitor=get_visitor(request, services),
    )
    return _ok()


async def endpoint_verify_email(request: Request) -> Response:
    """Confirma un correo. El de una cuenta nueva, además entra."""
    services = get_services(request)
    body = await _parse_body(request)
    key, visitor = _get_str(body, "key"), get_visitor(request, services)
    if services.keys.read(KeyKind.CHANGE_EMAIL, key):
        await services.profile.finish_email_change(key, visitor)
        return _ok({"account": None})
    opened = await services.access.verify_email(key, visitor)
    return await respond_opened(request, opened)


async def endpoint_close_device(request: Request) -> Response:
    """ "No fui yo", desde el correo de un equipo nuevo."""
    services = get_services(request)
    body = await _parse_body(request)
    await services.access.close_unknown_device(
        _get_str(body, "key"), get_visitor(request, services)
    )
    return _ok()
