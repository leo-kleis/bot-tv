"""Ajustes de todo el servidor."""

from __future__ import annotations

from typing import TYPE_CHECKING

from bot_tv.accounts import require_confirmed
from bot_tv.audit import Action
from bot_tv.auth.twitch_login import accepts_app
from bot_tv.config import SettingName, TwitchApp
from bot_tv.database.usage import FREE_LIMIT, USAGE
from bot_tv.mail.sender import DAILY_LIMIT
from bot_tv.web.api.helpers import (
    _err,
    _get_str,
    _ok,
    _parse_body,
    get_actor,
    get_runtimes,
    get_services,
    owner_only,
)
from bot_tv.web.api.install import (
    MISSING_FIELDS_MSG,
    UNKNOWN_APP_MSG,
    copy_master_key,
)
from bot_tv.web.api.session import request_origin
from bot_tv.web.gate import CALLBACK_PATH, GOOGLE_CALLBACK_PATH, get_session

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

    from bot_tv.audit.events import DetailValue
    from bot_tv.config import ServerSettings

AUDIT_DAYS = frozenset({90, 180, 365, 730})
LOG_DAYS = frozenset({7, 30, 90})
_MAX_CONTACT = 200
_SHOWN_ID = 4
BAD_DAYS_MSG = "Elige uno de los plazos de la lista."
BAD_CONTACT_MSG = "El contacto admite hasta 200 caracteres, en una sola línea."


@owner_only
async def endpoint_get(request: Request) -> Response:
    """Cómo está el servidor. Sin claves."""
    services, manager = get_services(request), request.app.state.ws_manager
    settings, app = services.settings, services.settings.twitch_app
    mail, here = settings.mail_account, request_origin(request)
    return _ok(
        {
            "twitch_id_end": app.client_id[-_SHOWN_ID:] if app else None,
            "mail": {
                "address": mail.address if mail else None,
                "sent_today": services.mailer.sent_today,
                "limit": DAILY_LIMIT,
            },
            "public_url": settings.public_url,
            # Con cuál se está usando ahora, y lo que habría que registrar con ella.
            "here": here,
            "redirect_uris": [here + CALLBACK_PATH, here + GOOGLE_CALLBACK_PATH],
            "database": {
                "operations": USAGE.this_month,
                "limit": FREE_LIMIT if services.is_prisma else None,
            },
            "audit_days": settings.audit_retention.days,
            "log_days": settings.log_retention.days,
            "contact": settings.privacy_contact,
            "key_copied_at": settings.master_key_copied_at,
            "online": manager.count_open(),
        }
    )


async def _change(
    request: Request,
    target: str,
    values: dict[SettingName, str],
    detail: dict[str, DetailValue],
) -> None:
    """Guarda ajustes con su registro. Un valor vacío quita el ajuste."""
    services = get_services(request)
    async with services.audit.action(
        get_actor(request), Action.CHANGE_SETTING, target=target, detail=detail
    ):
        if removed := [name for name, value in values.items() if not value]:
            await services.settings.remove(*removed)
        if kept := {name: value for name, value in values.items() if value}:
            await services.settings.save(kept)


@owner_only
async def endpoint_change_twitch(request: Request) -> Response:
    """Otra aplicación de Twitch, o un secreto nuevo de la misma."""
    require_confirmed(get_session(request))
    body = await _parse_body(request)
    app = TwitchApp(_get_str(body, "client_id"), _get_str(body, "client_secret"))
    if not app.client_id or not app.client_secret:
        return _err(MISSING_FIELDS_MSG)
    if not await accepts_app(app):
        return _err(UNKNOWN_APP_MSG)
    previous = get_services(request).settings.twitch_app
    is_other = previous is None or previous.client_id != app.client_id
    await _change(
        request,
        "twitch_app",
        {
            SettingName.TWITCH_CLIENT_ID: app.client_id,
            SettingName.TWITCH_CLIENT_SECRET: app.client_secret,
        },
        {"is_another_app": is_other},
    )
    # Los permisos son de cada aplicación: con otra, hay que volver a conectar.
    await get_runtimes(request).restart_running()
    return _ok({"needs_linking": is_other})


@owner_only
async def endpoint_change_address(request: Request) -> Response:
    """Deja como dirección pública la que se está usando.

    No se escribe a mano: una equivocada dejaría los enlaces de los correos sin destino.
    """
    require_confirmed(get_session(request))
    settings, here = get_services(request).settings, request_origin(request)
    if settings.public_url != here:
        detail: dict[str, DetailValue] = {"before": settings.public_url, "after": here}
        await _change(request, "public_url", {SettingName.PUBLIC_URL: here}, detail)
    return _ok()


@owner_only
async def endpoint_change_retention(request: Request) -> Response:
    """Cuánto se guarda. Vale para lo que se escriba desde ahora."""
    require_confirmed(get_session(request))
    services, body = get_services(request), await _parse_body(request)
    audit_days, log_days = body.get("audit_days"), body.get("log_days")
    if audit_days not in AUDIT_DAYS or log_days not in LOG_DAYS:
        return _err(BAD_DAYS_MSG)
    settings: ServerSettings = services.settings
    await _change(
        request,
        "retention",
        {
            SettingName.AUDIT_RETENTION_DAYS: str(audit_days),
            SettingName.LOG_RETENTION_DAYS: str(log_days),
        },
        {
            "audit_before": settings.audit_retention.days,
            "audit_after": audit_days,
            "logs_before": settings.log_retention.days,
            "logs_after": log_days,
        },
    )
    services.audit.retention = settings.audit_retention
    return _ok()


@owner_only
async def endpoint_change_contact(request: Request) -> Response:
    """Lo que muestra el aviso de privacidad, que es público. Vacío, nada."""
    require_confirmed(get_session(request))
    contact = _get_str(await _parse_body(request), "contact")
    if len(contact) > _MAX_CONTACT or not contact.isprintable():
        return _err(BAD_CONTACT_MSG)
    await _change(
        request,
        "privacy_contact",
        {SettingName.PRIVACY_CONTACT: contact},
        {"has_one": bool(contact)},
    )
    return _ok()


@owner_only
async def endpoint_copy_key(request: Request) -> Response:
    return await copy_master_key(request)
