"""Cómo ve la app cada cuenta, y la clave de Gemini que usa su agente."""

from __future__ import annotations

from typing import TYPE_CHECKING

from bot_tv.accounts import require_confirmed
from bot_tv.agent.gemini_key import GeminiKeyError, check_gemini_key
from bot_tv.audit import Action, AuditEvent
from bot_tv.database.repositories import AccountSecretName
from bot_tv.database.repositories.account_repo import Preferences
from bot_tv.web.api.helpers import (
    _err,
    _get_str,
    _ok,
    _parse_body,
    get_actor,
    get_runtime,
    get_services,
)
from bot_tv.web.gate import get_session

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

# Los que ofrece la interfaz: `TEXT_SIZE`, en frontend/src/lib/storage.ts.
MIN_TEXT_SIZE, MAX_TEXT_SIZE = 12, 22
BAD_TEXT_SIZE_MSG = f"El tamaño del texto va de {MIN_TEXT_SIZE} a {MAX_TEXT_SIZE}."
NO_KEY_TYPED_MSG = "Escribe la clave."


async def endpoint_get_preferences(request: Request) -> Response:
    """De la clave de Gemini solo se dice desde cuándo está."""
    services, account = get_services(request), get_session(request).account
    saved = await services.accounts.get_preferences(account.id)
    gemini = AccountSecretName.GEMINI_KEY
    return _ok(
        {
            "text_size": saved.text_size,
            "hide_bots": saved.hide_bots,
            "gemini_key_saved_at": await services.secrets.get_saved_at(
                account.id, gemini
            ),
        }
    )


async def endpoint_save_preferences(request: Request) -> Response:
    body = await _parse_body(request)
    size, hide_bots = body.get("text_size"), body.get("hide_bots")
    is_number = isinstance(size, int | float) and not isinstance(size, bool)
    if not is_number or not MIN_TEXT_SIZE <= size <= MAX_TEXT_SIZE:
        return _err(BAD_TEXT_SIZE_MSG)
    preferences = Preferences(float(size), hide_bots is True)
    services = get_services(request)
    await services.accounts.save_preferences(
        get_session(request).account.id, preferences
    )
    services.audit.enqueue(
        AuditEvent(
            get_actor(request),
            Action.CHANGE_PREFERENCE,
            detail={
                "text_size": str(preferences.text_size),
                "hide_bots": preferences.hide_bots,
            },
        )
    )
    return _ok()


async def endpoint_save_gemini_key(request: Request) -> Response:
    """Guarda la clave, si Google dice que sirve. No se vuelve a mostrar."""
    require_confirmed(get_session(request))
    key = _get_str(await _parse_body(request), "key")
    if not key:
        return _err(NO_KEY_TYPED_MSG)
    try:
        await check_gemini_key(key)
    except GeminiKeyError as e:
        return _err(str(e))
    await _change_gemini_key(request, key)
    return _ok()


async def endpoint_remove_gemini_key(request: Request) -> Response:
    require_confirmed(get_session(request))
    await _change_gemini_key(request, "")
    return _ok()


async def _change_gemini_key(request: Request, key: str) -> None:
    """Guarda otra clave, o ninguna. El consumo era de la anterior."""
    services, account = get_services(request), get_session(request).account
    async with services.audit.action(
        get_actor(request),
        Action.CHANGE_SERVICE_KEY,
        target="gemini",
        detail={"has_one": bool(key)},
    ):
        await services.secrets.save(account.id, AccountSecretName.GEMINI_KEY, key)
    await services.accounts.forget_agent_usage(account.id)
    if agent := get_runtime(request).agent:
        await agent.change_key()
