"""Cuentas: quiénes son, qué tienen abierto, y cortarles el acceso."""

from __future__ import annotations

from dataclasses import asdict
from datetime import datetime
from typing import TYPE_CHECKING, Any

from bot_tv.accounts import (
    INVALID_EMAIL_MSG,
    AccessError,
    AccessProblem,
    KeyKind,
    is_allowed_email,
    require_confirmed,
)
from bot_tv.accounts.access import INVITE_LIFETIME, mask_identifier
from bot_tv.accounts.notices import INVITE_PATH
from bot_tv.audit import Action
from bot_tv.database.repositories.activity_repo import DaySummary
from bot_tv.web.api.helpers import (
    NotFoundError,
    _err,
    _get_str,
    _ok,
    _parse_body,
    get_actor,
    get_runtimes,
    get_services,
    owner_only,
)
from bot_tv.web.api.me import parse_id
from bot_tv.web.gate import get_session

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

    from bot_tv.database.repositories.admin_repo import AccountSummary

UNKNOWN_ACCOUNT_MSG = "Esa cuenta ya no existe."
OWNER_MSG = "A quien administra no se le puede suspender."
REGISTERED_MSG = "Ese correo ya tiene una cuenta."


def _today() -> datetime:
    """La medianoche de aquí, no la de UTC."""
    return (
        datetime.now().astimezone().replace(hour=0, minute=0, second=0, microsecond=0)
    )


def _describe(
    request: Request, item: AccountSummary, today: DaySummary
) -> dict[str, Any]:
    account = item.account
    return {
        "number": account.number,
        "name": account.name,
        "email": account.email,
        "is_owner": account.is_owner,
        "is_active": account.is_active,
        "is_email_verified": account.is_email_verified,
        "is_online": request.app.state.ws_manager.is_open(account.id),
        "channel": item.channel,
        "twitch_id": item.twitch_id,
        "created_at": item.created_at,
        "last_seen_at": item.last_seen_at,
        "today": asdict(today),
    }


async def _find(request: Request) -> AccountSummary:
    number = request.path_params["number"]
    found = await get_services(request).admin.find_account(number)
    if found is None:
        raise NotFoundError(UNKNOWN_ACCOUNT_MSG)
    return found


@owner_only
async def endpoint_list(request: Request) -> Response:
    services = get_services(request)
    summaries = await services.admin.list_accounts()
    today = await services.activity.summarize_since(_today())
    return _ok(
        [
            _describe(request, item, today.get(item.account.number, DaySummary()))
            for item in summaries
        ]
    )


@owner_only
async def endpoint_get(request: Request) -> Response:
    """Una cuenta, con lo que tiene abierto."""
    services, item = get_services(request), await _find(request)
    today = await services.activity.summarize_since(_today())
    sessions = await services.sessions.list_open(item.account.id)
    return _ok(
        {
            **_describe(request, item, today.get(item.account.number, DaySummary())),
            "sessions": [
                {
                    "id": str(session.id),
                    "device": session.device,
                    "address": session.address,
                    "method": session.method,
                    "created_at": session.created_at,
                    "last_seen_at": session.last_seen_at,
                    "is_current": session.id == get_session(request).id,
                }
                for session in sessions
            ],
        }
    )


@owner_only
async def endpoint_close_sessions(request: Request) -> Response:
    """Cierra una sesión, o todas si no se dice cuál. La de quien lo pide, no."""
    require_confirmed(get_session(request))
    services, account = get_services(request), (await _find(request)).account
    body = await _parse_body(request)
    session_id = parse_id(_get_str(body, "session")) if "session" in body else None
    own = get_session(request)
    async with services.audit.action(
        get_actor(request),
        Action.CLOSE_ACCOUNT_SESSIONS,
        target=f"Cuenta {account.number}",
        detail={"session": str(session_id) if session_id else "all"},
    ):
        if "session" not in body:
            keeps = own.id if own.account.id == account.id else None
            await services.sessions.close_all(account.id, keeps)
        elif session_id is not None and session_id != own.id:
            await services.sessions.close_one(account.id, session_id)
    return _ok()


@owner_only
async def endpoint_suspend(request: Request) -> Response:
    """Le cierra todo y no la deja volver a entrar. Sus datos no se tocan."""
    return await _set_active(request, is_active=False)


@owner_only
async def endpoint_restore(request: Request) -> Response:
    return await _set_active(request, is_active=True)


async def _set_active(request: Request, *, is_active: bool) -> Response:
    require_confirmed(get_session(request))
    services, account = get_services(request), (await _find(request)).account
    if account.is_owner:
        return _err(OWNER_MSG, status=409)
    action = Action.RESTORE_ACCOUNT if is_active else Action.SUSPEND_ACCOUNT
    async with services.audit.action(
        get_actor(request), action, target=f"Cuenta {account.number}"
    ):
        await services.admin.set_active(account.id, is_active=is_active)
        if not is_active:
            # Primero el estado: entre medio no alcanza a entrar otra vez.
            await services.sessions.close_all(account.id)
            async with get_runtimes(request).removing(account.id):
                request.app.state.ws_manager.forget(account.id)
    return _ok()


@owner_only
async def endpoint_invite(request: Request) -> Response:
    """Un enlace de un solo uso, para un correo. También se le envía."""
    services, owner = get_services(request), get_session(request)
    require_confirmed(owner)
    email = _get_str(await _parse_body(request), "email").lower()
    if not is_allowed_email(email):
        return _err(INVALID_EMAIL_MSG)
    if not services.notices.can_send:
        raise AccessError(AccessProblem.NO_MAIL)
    if await services.accounts.has_email(email):
        return _err(REGISTERED_MSG, status=409)
    key, fingerprint = services.keys.new(KeyKind.INVITE)
    async with services.audit.action(
        get_actor(request), Action.INVITE, target=mask_identifier(email)
    ):
        await services.accounts.create_link(
            KeyKind.INVITE, fingerprint, INVITE_LIFETIME, email=email
        )
    services.notices.invite(email, key, owner.account.name)
    return _ok({"url": services.notices.link(INVITE_PATH, key), "email": email})
