"""Lo propio de una cuenta: correo, contraseña, refuerzos, dispositivos y llaves."""

from __future__ import annotations

from typing import TYPE_CHECKING
from uuid import UUID

from webauthn.helpers import bytes_to_base64url

from bot_tv.accounts import (
    INVALID_EMAIL_MSG,
    AccessError,
    AccessProblem,
    is_allowed_email,
)
from bot_tv.web.api.helpers import _err, _get_str, _ok, _parse_body, get_services
from bot_tv.web.api.session import (
    get_credential,
    site_of,
)
from bot_tv.web.gate import get_session, get_visitor

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response


async def endpoint_get_me(request: Request) -> Response:
    account = get_session(request).account
    return _ok(
        {
            "email": account.email,
            "is_email_verified": account.is_email_verified,
            "password_changed_at": account.password_changed_at,
            "only_strong_sign_in": account.only_strong_sign_in,
            "code_on_new_device": account.code_on_new_device,
        }
    )


async def endpoint_change_email(request: Request) -> Response:
    services = get_services(request)
    body = await _parse_body(request)
    email = _get_str(body, "email")
    if not is_allowed_email(email):
        return _err(INVALID_EMAIL_MSG)
    if not services.notices.can_send:
        raise AccessError(AccessProblem.NO_MAIL)
    await services.profile.request_email_change(
        get_session(request), email, get_visitor(request, services)
    )
    return _ok()


async def endpoint_change_password(request: Request) -> Response:
    services = get_services(request)
    password = (await _parse_body(request)).get("password")
    await services.profile.change_password(
        get_session(request),
        password if isinstance(password, str) else "",
        get_visitor(request, services),
    )
    return _ok()


async def endpoint_change_protection(request: Request) -> Response:
    """Enciende o apaga uno de los dos refuerzos."""
    services = get_services(request)
    body = await _parse_body(request)
    session, visitor = get_session(request), get_visitor(request, services)
    changes = {
        "only_strong_sign_in": services.profile.set_only_strong,
        "code_on_new_device": services.profile.set_code_on_new_device,
    }
    change, is_on = changes.get(_get_str(body, "name")), body.get("on")
    if change is None or not isinstance(is_on, bool):
        return _err("Ese refuerzo no existe.", status=404)
    await change(session, visitor, is_on=is_on)
    return _ok()


async def endpoint_list_devices(request: Request) -> Response:
    """Dónde está abierta la cuenta. La primera es esta misma."""
    services, session = get_services(request), get_session(request)
    opened = await services.sessions.list_open(session.account.id)
    opened.sort(key=lambda item: item.id != session.id)
    return _ok(
        [
            {
                # Sin navegador conocido no hay qué cerrar por separado.
                "id": str(item.device_id) if item.device_id else None,
                "name": item.device,
                "address": item.address,
                "method": item.method,
                "created_at": item.created_at,
                "is_current": item.id == session.id,
            }
            for item in opened
        ]
    )


async def endpoint_close_device(request: Request) -> Response:
    """Cierra un dispositivo. Sin decir cuál, todos menos este."""
    services, session = get_services(request), get_session(request)
    visitor = get_visitor(request, services)
    body = await _parse_body(request)
    if "id" not in body:
        await services.profile.close_other_devices(session, visitor)
        return _ok()
    device_id = parse_id(_get_str(body, "id"))
    if device_id is None:
        return _err("Ese dispositivo ya no está.", status=404)
    await services.profile.close_device(session, device_id, visitor)
    return _ok()


async def endpoint_list_passkeys(request: Request) -> Response:
    services = get_services(request)
    passkeys = await services.passkeys.list_for(get_session(request).account)
    return _ok(
        [
            {
                "id": str(passkey.id),
                "name": passkey.name,
                "site": passkey.rp_id,
                # Con ella, el navegador reconoce la que está en su equipo.
                "credential_id": bytes_to_base64url(passkey.credential_id),
                "created_at": passkey.created_at,
                "last_used_at": passkey.last_used_at,
            }
            for passkey in passkeys
        ]
    )


async def endpoint_start_adding_passkey(request: Request) -> Response:
    challenge = await get_services(request).passkeys.start_adding(
        get_session(request), site_of(request)
    )
    return _ok({"options": challenge.options, "attempt": challenge.attempt})


async def endpoint_add_passkey(request: Request) -> Response:
    services = get_services(request)
    body = await _parse_body(request)
    await services.passkeys.finish_adding(
        get_session(request),
        site_of(request),
        _get_str(body, "attempt"),
        get_credential(body),
        get_visitor(request, services),
        _get_str(body, "name"),
    )
    return _ok()


async def endpoint_remove_passkey(request: Request) -> Response:
    services = get_services(request)
    body = await _parse_body(request)
    passkey_id = parse_id(_get_str(body, "id"))
    if passkey_id is None:
        return _err("Esa llave ya no existe.", status=404)
    await services.passkeys.remove(
        get_session(request), passkey_id, get_visitor(request, services)
    )
    return _ok()


def parse_id(text: str) -> UUID | None:
    try:
        return UUID(text)
    except ValueError:
        return None
