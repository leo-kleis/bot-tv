"""Llevarse todo lo de una cuenta, o borrarlo."""

from __future__ import annotations

from typing import TYPE_CHECKING

from starlette.background import BackgroundTask
from starlette.responses import Response, StreamingResponse

from bot_tv.accounts import require_confirmed
from bot_tv.accounts.own_data import build_archive
from bot_tv.audit import Action, AuditEvent
from bot_tv.auth import AccountRole
from bot_tv.auth.google import revoke as revoke_google
from bot_tv.config import SettingName
from bot_tv.web.api.accounts import get_permission, withdraw
from bot_tv.web.api.helpers import (
    _err,
    _get_str,
    _ok,
    _parse_body,
    get_actor,
    get_runtimes,
    get_services,
)
from bot_tv.web.gate import forget_session, get_session

if TYPE_CHECKING:
    from starlette.requests import Request

    from bot_tv.services import Services

EXPORT_FILE = "bot-tv-mis-datos.zip"
OTHER_EMAIL_MSG = "Ese no es el correo de tu cuenta."
OWNER_WITH_OTHERS_MSG = (
    "Administras este servidor y todavía hay otras cuentas: sin la tuya, nadie podría "
    "administrarlo."
)


async def endpoint_export(request: Request) -> Response:
    """Un ZIP con todo lo de la cuenta, sin claves."""
    services, session = get_services(request), get_session(request)
    require_confirmed(session)
    # Lo que el bot tiene por guardar también es suyo.
    if (runtime := get_runtimes(request).find(session.account.id)) and runtime.bot:
        await runtime.bot.chat_repo.flush()
    await services.audit.record(AuditEvent(get_actor(request), Action.EXPORT_DATA))
    services.notices.data_exported(session.account.email)
    return StreamingResponse(
        build_archive(services.own_data, services.audit, session.account),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{EXPORT_FILE}"',
            "Cache-Control": "no-store",
        },
    )


async def endpoint_delete_account(request: Request) -> Response:
    """Borra la cuenta y todo lo suyo. No se puede deshacer."""
    services, account = get_services(request), get_session(request).account
    require_confirmed(get_session(request))
    typed = _get_str(await _parse_body(request), "email")
    if typed.lower() != account.email:
        return _err(OTHER_EMAIL_MSG)
    if account.is_owner and await services.own_data.has_other_accounts(account.id):
        return _err(OWNER_WITH_OTHERS_MSG, status=409)

    screens = request.app.state.ws_manager
    async with services.audit.action(get_actor(request), Action.DELETE_ACCOUNT):
        # Primero se cierra todo: nadie debe escribir algo de una cuenta que ya no está.
        await services.sessions.close_all(account.id)
        try:
            async with get_runtimes(request).removing(account.id):
                permissions = [
                    await get_permission(services, account.id, role)
                    for role in AccountRole
                ]
                await services.own_data.delete(account.id)
        finally:
            # Se borrara o no, su bot es otro. Y alguien pudo entrar mientras tanto.
            screens.forget(account.id)
            await services.sessions.close_all(account.id)
        # Recién ahora: si la base falla, la cuenta sigue igual.
        for permission in permissions:
            await withdraw(services, permission)
    services.notices.account_deleted(account.email)
    response = _ok()
    forget_session(response, request.scope)
    if account.is_owner:
        response.background = BackgroundTask(_forget_sender, services)
    return response


async def _forget_sender(services: Services) -> None:
    """La cuenta de Gmail que envía era de quien administraba: sale el último correo."""
    await services.notices.close()
    await services.mail_change.discard()
    if sender := services.settings.mail_account:
        await services.settings.remove(
            SettingName.MAIL_ADDRESS, SettingName.MAIL_REFRESH_TOKEN
        )
        await revoke_google(sender)
