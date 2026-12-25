"""El chat de otro canal, y las personas que pidieron no quedar guardadas."""

from __future__ import annotations

from dataclasses import asdict
from datetime import datetime
from typing import TYPE_CHECKING

from starlette.responses import JSONResponse
from starlette.routing import Route

from bot_tv.accounts import require_confirmed
from bot_tv.audit import Action, AuditEvent
from bot_tv.auth import AccountRole
from bot_tv.database.repositories.visited_repo import VisitPreferences
from bot_tv.visited import VisitError
from bot_tv.visited.chat import ChannelLists
from bot_tv.web.api.analytics import OTHER_CHANNEL_ANALYTICS
from bot_tv.web.api.helpers import (
    NotFoundError,
    _err,
    _get_str,
    _ok,
    _parse_body,
    _parse_int_param,
    get_actor,
    get_bot,
    get_runtime,
    get_services,
)
from bot_tv.web.api.users import (
    describe_page,
    describe_people,
    read_people_filters,
    redirect_to_picture,
)
from bot_tv.web.gate import get_session

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

    from bot_tv.visited import VisitedChat

MAX_MESSAGE_LENGTH = 500
RETENTION_DAYS = frozenset({7, 30, 90})
_PAGE_MESSAGES = 50
_MAX_PAGE_MESSAGES = 100
NO_NAME_MSG = "Escribe el nombre del canal."
NO_PERSON_MSG = "Escribe el nombre de la persona."
BAD_MESSAGE_MSG = f"Escribe un mensaje de hasta {MAX_MESSAGE_LENGTH} caracteres."
UNKNOWN_ACTION_MSG = "Esa acción no existe."
BAD_PREFERENCES_MSG = "Elige uno de los plazos de la lista."


def _get_chat(request: Request) -> VisitedChat:
    return get_runtime(request).visited


async def handle_visit_error(request: Request, exc: Exception) -> JSONResponse:
    """No se pudo en otro canal: `create_app` responde con el motivo."""
    is_refused = isinstance(exc, VisitError) and exc.is_refused
    return _err(str(exc), status=409 if is_refused else 502)


async def endpoint_list_channels(request: Request) -> Response:
    """Donde modera, los últimos que abrió, y con qué cuenta entraría."""
    account = get_session(request).account
    linked = await get_services(request).tokens.get_accounts(account.id)
    used = linked.get(AccountRole.BROADCASTER) or linked.get(AccountRole.BOT)
    if used is None:
        return _ok({"used": None, **asdict(ChannelLists([], [], []))})
    lists = await _get_chat(request).get_channels()
    return _ok(
        {
            "used": {"role": used.role, "username": used.username},
            **asdict(lists),
        }
    )


async def endpoint_get_picture(request: Request) -> Response:
    """La foto de alguien de otro canal: la app no la tiene, y la pide a Twitch."""
    user_id = request.path_params["user"]
    # Se pregunta junto a otras: una que no es un número haría fallar a todas.
    if not (user_id.isascii() and user_id.isdigit()):
        raise NotFoundError
    url = await _get_chat(request).pictures.find(user_id)
    return redirect_to_picture(url, user_id)


async def endpoint_get_chatters(request: Request) -> Response:
    """Quién está en el chat del canal abierto, si se modera ahí."""
    chat = _get_chat(request)
    total, people = await chat.get_chatters(request.path_params["channel"])
    return _ok({"total": total, "people": [asdict(person) for person in people]})


async def endpoint_open_channel(request: Request) -> Response:
    """Lo que se escriba en él llega por la conexión en vivo."""
    name = _get_str(await _parse_body(request), "name")
    if not name:
        return _err(NO_NAME_MSG)
    await _get_chat(request).open(name, get_actor(request))
    return _ok()


async def endpoint_set_favorite(request: Request) -> Response:
    """Agrega un canal a los favoritos, o lo quita."""
    is_favorite = (await _parse_body(request)).get("is_favorite")
    channel_id = request.path_params["channel"]
    if not isinstance(is_favorite, bool):
        return _err(UNKNOWN_ACTION_MSG)
    chat = _get_chat(request)
    if is_favorite:
        login = await chat.add_favorite(channel_id)
    else:
        account = get_session(request).account
        login = await chat.repo.remove_favorite(account.id, channel_id)
        if login is None:
            return _ok()
    get_services(request).audit.enqueue(
        AuditEvent(
            get_actor(request),
            Action.CHANGE_PREFERENCE,
            target="favorite_channels",
            detail={"channel": login, "on": is_favorite},
        )
    )
    return _ok()


async def endpoint_clear_recent(request: Request) -> Response:
    """Vacía la lista de los últimos canales, sin borrar lo que se guardó de ellos."""
    await _get_chat(request).repo.clear_recent(get_session(request).account.id)
    get_services(request).audit.enqueue(
        AuditEvent(
            get_actor(request), Action.CHANGE_PREFERENCE, target="recent_channels"
        )
    )
    return _ok()


async def endpoint_leave_channel(request: Request) -> Response:
    await _get_chat(request).leave()
    return _ok()


async def endpoint_send_to_channel(request: Request) -> Response:
    body = await _parse_body(request)
    message = _get_str(body, "message")
    if not message or len(message) > MAX_MESSAGE_LENGTH:
        return _err(BAD_MESSAGE_MSG)
    channel_id = request.path_params["channel"]
    await _get_chat(request).send(channel_id, message, get_actor(request))
    return _ok()


async def endpoint_moderate_channel(request: Request) -> Response:
    """Borrar un mensaje, purgar o banear. Solo siendo moderador ahí."""
    chat, actor = _get_chat(request), get_actor(request)
    body, channel_id = await _parse_body(request), request.path_params["channel"]
    user_id, message_id = _get_str(body, "user_id"), _get_str(body, "message_id")
    match request.path_params["action"]:
        case "ban" if user_id:
            reason = _get_str(body, "reason") or None
            await chat.ban(channel_id, user_id, reason, actor)
        case "purge" if user_id:
            await chat.purge(channel_id, user_id, actor)
        case "delete" if message_id:
            await chat.delete_message(channel_id, message_id, actor)
        case _:
            return _err(UNKNOWN_ACTION_MSG, status=404)
    return _ok()


async def endpoint_list_channel_people(request: Request) -> Response:
    """La comunidad del canal abierto: quienes lo siguen y quienes escribieron."""
    filters = read_people_filters(request)
    if isinstance(filters, JSONResponse):
        return filters
    channel_id = request.path_params["channel"]
    other = await get_bot(request).moderated.open(channel_id)
    found = await other.list_people(**filters)
    rows = found["users"]
    users = [
        {**person, "is_follow_known": row["is_follow_known"]}
        for person, row in zip(describe_people(rows, channel_id), rows, strict=True)
    ]
    return _ok({**found, "users": users, **describe_page(filters, found["total"])})


async def endpoint_get_channel_person(request: Request) -> Response:
    """Alguien de esa comunidad: su rol, su apodo, y desde cuándo sigue el canal."""
    channel_id = request.path_params["channel"]
    other = await get_bot(request).moderated.open(channel_id)
    person = await other.get_person(request.path_params["user"])
    if person is None:
        raise NotFoundError("Esa persona no está en esta comunidad.")
    return _ok(
        {
            **person,
            "is_follower": person["followed_at"] is not None,
            "is_broadcaster": person["user_id"] == channel_id,
        }
    )


async def endpoint_get_channel_history(request: Request) -> Response:
    """Lo que una persona escribió en ese canal mientras se tuvo abierto."""
    limit = _parse_int_param(
        request, "limit", _PAGE_MESSAGES, max_val=_MAX_PAGE_MESSAGES
    )
    if isinstance(limit, JSONResponse):
        return limit
    before = _read_moment(request.query_params.get("before", ""))
    chat, session = _get_chat(request), get_session(request)
    channel_id = request.path_params["channel"]
    chat.require_visit(channel_id)
    await chat.flush()
    messages = await chat.repo.get_messages(
        session.account.id,
        channel_id,
        request.path_params["user"],
        before,
        limit,
    )
    return _ok(
        {
            "messages": [
                {"id": str(m.id), "message": m.message, "timestamp": m.timestamp}
                for m in messages
            ],
            "has_more": len(messages) == limit,
        }
    )


def _read_moment(text: str) -> datetime | None:
    try:
        moment = datetime.fromisoformat(text)
    except ValueError:
        return None
    return moment if moment.tzinfo else None


# ── Qué se guarda ──────────────────────────────────────────────────────────


async def endpoint_get_visit_preferences(request: Request) -> Response:
    chat, account = _get_chat(request), get_session(request).account
    preferences = await chat.repo.get_preferences(account.id)
    forgotten = await chat.repo.get_forgotten(account.id)
    names = await chat.get_names([user_id for user_id, _ in forgotten])
    return _ok(
        {
            "is_saving": preferences.is_saving,
            "days": preferences.days,
            "forgotten": [
                {"user_id": user_id, "name": names.get(user_id), "since": since}
                for user_id, since in forgotten
            ],
        }
    )


async def endpoint_save_visit_preferences(request: Request) -> Response:
    """Si se guarda lo de otros canales, y por cuánto tiempo."""
    body = await _parse_body(request)
    is_saving, days = body.get("is_saving"), body.get("days")
    is_valid = isinstance(is_saving, bool) and isinstance(days, int)
    if not is_valid or days not in RETENTION_DAYS:
        return _err(BAD_PREFERENCES_MSG)
    chat, account = _get_chat(request), get_session(request).account
    if days < (await chat.repo.get_preferences(account.id)).days:
        # Lo que pasa del plazo nuevo se borra ahora, y no vuelve.
        require_confirmed(get_session(request))
    async with get_services(request).audit.action(
        get_actor(request),
        Action.CHANGE_PREFERENCE,
        target="visited_chats",
        detail={"is_saving": is_saving, "days": days},
    ):
        await chat.repo.save_preferences(account.id, VisitPreferences(is_saving, days))
        # Con un plazo más corto, lo que sobra se va ahora.
        await chat.repo.purge()
    await chat.reload_preferences()
    return _ok()


async def endpoint_forget_person(request: Request) -> Response:
    """Borra lo que alguien escribió, y no lo guarda más. No se puede deshacer."""
    require_confirmed(get_session(request))
    name = _get_str(await _parse_body(request), "name").lstrip("@").lower()
    if not name:
        return _err(NO_PERSON_MSG)
    person = await _get_chat(request).find_person(name)
    if person is None:
        return _err("Esa persona no existe en Twitch.", status=404)
    user_id, display_name = person
    async with get_services(request).audit.action(
        get_actor(request), Action.FORGET_PERSON, detail={"user_id": user_id}
    ):
        await get_runtime(request).forget_person(user_id, name)
    return _ok({"user_id": user_id, "name": display_name})


async def endpoint_remember_person(request: Request) -> Response:
    """Vuelve a guardar lo que escriba desde ahora."""
    user_id = _get_str(await _parse_body(request), "user_id")
    account = get_session(request).account
    if not await _get_chat(request).repo.remember(account.id, user_id):
        raise NotFoundError("Esa persona no está en la lista.")
    get_services(request).audit.enqueue(
        AuditEvent(
            get_actor(request), Action.REMEMBER_PERSON, detail={"user_id": user_id}
        )
    )
    return _ok()


def channel_routes() -> list[Route]:
    """El chat de otro canal, y qué se guarda de él."""
    channel = "/api/channels/{channel}"
    preferences = "/api/preferences/channels"
    return [
        Route("/api/channels", endpoint_list_channels, methods=["GET"]),
        Route("/api/channels/pictures/{user}", endpoint_get_picture, methods=["GET"]),
        Route("/api/channels/open", endpoint_open_channel, methods=["POST"]),
        Route("/api/channels/leave", endpoint_leave_channel, methods=["POST"]),
        Route("/api/channels/recent/clear", endpoint_clear_recent, methods=["POST"]),
        Route(f"{channel}/favorite", endpoint_set_favorite, methods=["POST"]),
        Route(f"{channel}/send", endpoint_send_to_channel, methods=["POST"]),
        Route(f"{channel}/people", endpoint_list_channel_people, methods=["GET"]),
        Route(
            f"{channel}/people/{{user}}", endpoint_get_channel_person, methods=["GET"]
        ),
        *(
            Route(f"{channel}/analytics/{name}", endpoint, methods=["GET"])
            for name, endpoint in OTHER_CHANNEL_ANALYTICS.items()
        ),
        Route(f"{channel}/chatters", endpoint_get_chatters, methods=["GET"]),
        Route(
            f"{channel}/moderation/{{action}}",
            endpoint_moderate_channel,
            methods=["POST"],
        ),
        Route(
            f"{channel}/people/{{user}}/messages",
            endpoint_get_channel_history,
            methods=["GET"],
        ),
        Route(preferences, endpoint_get_visit_preferences, methods=["GET"]),
        Route(preferences, endpoint_save_visit_preferences, methods=["POST"]),
        Route("/api/people/forget", endpoint_forget_person, methods=["POST"]),
        Route("/api/people/remember", endpoint_remember_person, methods=["POST"]),
    ]
