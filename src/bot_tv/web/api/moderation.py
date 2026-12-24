"""Endpoints de la API REST para acciones de moderación de chat."""

from __future__ import annotations

import logging

from starlette.requests import Request
from starlette.responses import Response

from bot_tv.actions.moderation import (
    action_ban_user,
    action_clear_chat,
    action_delete_message,
    action_purge_user,
    action_unban_user,
)
from bot_tv.web.api.helpers import (
    MESSAGE_NOT_FOUND_MSG,
    NotFoundError,
    _err,
    _get_str,
    _ok,
    _parse_body,
    get_actor,
    get_bot,
    note_foreign_message,
)

LOGGER = logging.getLogger(__name__)


async def endpoint_moderation_ban(request: Request) -> Response:
    """Endpoint POST /api/moderation/ban."""
    bot = get_bot(request)
    body = await _parse_body(request)
    username = _get_str(body, "username")
    reason = _get_str(body, "reason") or None

    if not username:
        return _err("Campo 'username' requerido.")

    res = await action_ban_user(bot, get_actor(request), username, reason=reason)
    if not res.ok:
        return _err(res.error or "No se pudo banear al usuario.")

    return _ok({"username": res.target_username, "banned": True, "reason": reason})


async def endpoint_moderation_unban(request: Request) -> Response:
    """Endpoint POST /api/moderation/unban."""
    bot = get_bot(request)
    body = await _parse_body(request)
    username = _get_str(body, "username")

    if not username:
        return _err("Campo 'username' requerido.")

    res = await action_unban_user(bot, get_actor(request), username)
    if not res.ok:
        return _err(res.error or "No se pudo desbanear al usuario.")

    return _ok({"username": res.target_username, "unbanned": True})


async def endpoint_moderation_delete_message(request: Request) -> Response:
    """Endpoint POST /api/moderation/delete_message."""
    bot = get_bot(request)
    body = await _parse_body(request)
    username = _get_str(body, "username")
    message_id = _get_str(body, "message_id") or None
    actor = get_actor(request)

    if message_id is not None:
        await note_foreign_message(request, bot, message_id)
        res = await action_delete_message(bot, actor, username, message_id)
        if res.is_missing:
            raise NotFoundError(MESSAGE_NOT_FOUND_MSG)
    elif body.get("clear_all"):
        res = await action_clear_chat(bot, actor)
    else:
        return _err(
            "Campo 'message_id' requerido (o 'clear_all': true para limpiar el chat)."
        )
    if not res.ok:
        return _err(res.error or "No se pudo eliminar el mensaje.")

    return _ok(
        {
            "username": username,
            "message_id": message_id,
            "cleared_all": message_id is None,
        }
    )


async def endpoint_moderation_purge(request: Request) -> Response:
    """Endpoint POST /api/moderation/purge."""
    bot = get_bot(request)
    body = await _parse_body(request)
    username = _get_str(body, "username")

    if not username:
        return _err("Campo 'username' requerido.")

    res = await action_purge_user(bot, get_actor(request), username)
    if not res.ok:
        return _err(res.error or "No se pudo purgar al usuario.")

    return _ok({"username": res.target_username, "purged": True})
