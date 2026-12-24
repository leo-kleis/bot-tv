"""Helpers HTTP para los endpoints de la API REST."""

from __future__ import annotations

import contextlib
import json
from collections.abc import Awaitable, Callable
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any, NoReturn

from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from bot_tv.accounts import AccessError, AccessProblem
from bot_tv.audit import Action, Actor, AuditEvent, Outcome
from bot_tv.auth.attempts import ATTEMPT_LIFETIME_SECONDS
from bot_tv.events import ChatMessageEvent
from bot_tv.web.gate import get_session, get_visitor

if TYPE_CHECKING:
    from bot_tv.agent import TalkAgent
    from bot_tv.bot import Bot
    from bot_tv.runtime import BotRuntime
    from bot_tv.runtimes import Runtimes
    from bot_tv.services import Services

MAX_BODY_BYTES = 65536
OWNER_ONLY_MSG = "Solo puede hacerlo quien administra el servidor."
BOT_UNAVAILABLE_MSG = "El bot no está en marcha. Revisa Configuración."
STREAM_NOT_FOUND_MSG = "Ese directo no existe."
MESSAGE_NOT_FOUND_MSG = "Ese mensaje no existe."


class BotUnavailableError(Exception):
    """El endpoint necesita el bot y no está en marcha: `create_app` responde 503."""


class NotFoundError(Exception):
    """Lo pedido no existe para esta cuenta: `create_app` responde 404."""


def get_services(request: Request) -> Services:
    return request.app.state.services


def get_actor(request: Request) -> Actor:
    """Quién pide, para la auditoría."""
    session = get_session(request)
    visitor = get_visitor(request, get_services(request))
    return visitor.as_actor(session.account, session.id)


def get_runtimes(request: Request) -> Runtimes:
    return request.app.state.runtimes


def get_runtime(request: Request) -> BotRuntime:
    """El bot de la cuenta que pide. No hay cómo pedir el de otra."""
    return get_runtimes(request).get(get_session(request).account.id)


def get_bot(request: Request) -> Bot:
    """El bot en marcha. Llamarlo antes de cualquier `try` del endpoint."""
    bot = get_runtime(request).bot
    if bot is None:
        raise BotUnavailableError
    return bot


def get_agent(request: Request) -> TalkAgent:
    """El agente del bot en marcha. Llamarlo antes de cualquier `try` del endpoint."""
    agent = get_runtime(request).agent
    if agent is None:
        raise BotUnavailableError
    return agent


async def handle_bot_unavailable(request: Request, exc: Exception) -> JSONResponse:
    return _err(BOT_UNAVAILABLE_MSG, status=503)


async def handle_audit_unavailable(request: Request, exc: Exception) -> JSONResponse:
    return _err(str(exc), status=503)


async def handle_not_found(request: Request, exc: Exception) -> JSONResponse:
    return _err(str(exc), status=404)


# ── Datos de otra cuenta ───────────────────────────────────────────────────
# Se responde lo mismo que si no existieran, y el intento queda en la auditoría.


def _note_foreign(request: Request, kind: str, target: str) -> None:
    get_services(request).audit.enqueue(
        AuditEvent(
            get_actor(request),
            Action.FOREIGN_DATA,
            Outcome.REFUSED,
            target=target,
            detail={"kind": kind},
        )
    )


async def require_own_stream(request: Request, bot: Bot, stream_id: str) -> None:
    """Falla con `NotFoundError` si el directo no es del canal de la cuenta."""
    if await bot.analytics_repo.has_stream(stream_id):
        return
    if await bot.ownership_repo.is_foreign_stream(stream_id):
        _note_foreign(request, "stream", stream_id)
    raise NotFoundError(STREAM_NOT_FOUND_MSG)


async def note_foreign_message(request: Request, bot: Bot, message_id: str) -> None:
    """Anota si se quiso borrar un mensaje de otro canal.

    No lo impide: Twitch responde que en este no existe, igual que con uno inventado.
    """
    if await bot.ownership_repo.is_foreign_message(message_id):
        _note_foreign(request, "message", message_id)


async def refuse_unknown_sender(request: Request, bot: Bot, sender_id: str) -> None:
    """Anota si se quiso escribir con la cuenta de Twitch de otra persona."""
    if await bot.ownership_repo.is_foreign_twitch_account(sender_id):
        _note_foreign(request, "sender", sender_id)


async def raise_unknown_person(request: Request, bot: Bot, username: str) -> NoReturn:
    """La cuenta no conoce a esta persona. Si otra sí, queda anotado."""
    is_foreign = not _is_on_screen(bot, username) and (
        await bot.ownership_repo.is_foreign_person(username)
    )
    if is_foreign:
        _note_foreign(request, "person", username)
    raise NotFoundError(f"Usuario '{username}' no encontrado.")


def _is_on_screen(bot: Bot, username: str) -> bool:
    """Acaba de entrar o de escribir en el canal: todavía se está guardando quién es."""
    name = username.lower()
    history = bot.event_bus.get_history(ChatMessageEvent)
    seen = [e.username for e in history if isinstance(e, ChatMessageEvent)]
    if bot.irc is not None:
        seen += [e.username for e in bot.irc.connected_users.values()]
        seen += [e.username for e in bot.irc.parted_users.values()]
    return any(name == other.lower() for other in seen)


_ACCESS_STATUS = {
    AccessProblem.TOO_MANY: 429,
    AccessProblem.NOT_CONFIRMED: 403,
    AccessProblem.NO_MAIL: 503,
}


async def handle_access_error(request: Request, exc: Exception) -> JSONResponse:
    """Por qué no se pudo entrar o hacer un cambio de la cuenta, con su código."""
    if not isinstance(exc, AccessError):
        raise exc
    content = {
        "ok": False,
        "error": str(exc),
        "code": exc.problem,
        "until": exc.until.isoformat() if exc.until else None,
    }
    return JSONResponse(content, _ACCESS_STATUS.get(exc.problem, 400))


type Endpoint = Callable[[Request], Awaitable[Response]]


def save_attempt(
    request: Request, response: Response, name: str, sealed: str, path: str
) -> None:
    """Deja en el navegador una ida a otro sitio. Solo la lee la dirección de vuelta."""
    response.set_cookie(
        name,
        sealed,
        max_age=ATTEMPT_LIFETIME_SECONDS,
        path=path,
        httponly=True,
        secure=request.url.scheme == "https",
        # Con "strict" no volvería: el retorno llega desde el otro sitio.
        samesite="lax",
    )


def owner_only(endpoint: Endpoint) -> Endpoint:
    """Solo para quien administra. Que otra cuenta lo intente queda anotado."""

    async def guarded(request: Request) -> Response:
        session = get_session(request)
        if session.account.is_owner:
            return await endpoint(request)
        get_services(request).audit.enqueue(
            AuditEvent(
                get_actor(request),
                Action.ACCESS_DENIED,
                Outcome.REFUSED,
                target=request.url.path,
            )
        )
        return _err(OWNER_ONLY_MSG, status=403)

    return guarded


def _serialize(obj: Any) -> Any:
    """Serializa recursivamente estructuras para JSON seguro."""
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    if isinstance(obj, dict):
        return {str(k): _serialize(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, set)):
        return [_serialize(item) for item in obj]
    if hasattr(obj, "isoformat"):
        return obj.isoformat()
    return obj


def _ok(data: object = None) -> JSONResponse:
    return JSONResponse({"ok": True, "data": _serialize(data)})


def _err(message: str, status: int = 400) -> JSONResponse:
    return JSONResponse({"ok": False, "error": message}, status_code=status)


def _json_ok(data: Any = None) -> JSONResponse:
    """Genera respuesta JSON estandarizada con código 200 y serialización segura."""
    return _ok(data)


def _json_err(message: str, status_code: int = 400) -> JSONResponse:
    """Genera respuesta JSON estandarizada de error."""
    return _err(message, status=status_code)


def _get_str(body: dict[str, Any], key: str, default: str = "") -> str:
    """Extrae de forma segura un string con strip desde el diccionario del body."""
    val = body.get(key, default)
    return val.strip() if isinstance(val, str) else default


def _parse_int_param(
    request: Request,
    name: str,
    default: int,
    *,
    min_val: int = 1,
    max_val: int | None = 500,
    strict_min: bool = False,
) -> int | JSONResponse:
    """Parsea un query param entero y retorna error 400 si no es válido."""
    raw = request.query_params.get(name)
    if raw is None or not raw.strip():
        clamped = max(min_val, default)
        return min(max_val, clamped) if max_val is not None else clamped

    try:
        val = int(raw.strip())
    except ValueError:
        return _err(
            f"El parámetro '{name}' debe ser un número entero válido.",
            status=400,
        )

    if strict_min and val < min_val:
        return _err(
            f"El parámetro '{name}' debe ser un número entero >= {min_val}.",
            status=400,
        )

    clamped = max(min_val, val)
    return min(max_val, clamped) if max_val is not None else clamped


async def _parse_body(
    request: Request, max_bytes: int = MAX_BODY_BYTES
) -> dict[str, Any]:
    """Parsea el body JSON de la request validando Content-Type, tamaño y estructura."""
    content_length = request.headers.get("content-length")
    if content_length:
        with contextlib.suppress(ValueError):
            if int(content_length) > max_bytes:
                return {}

    with contextlib.suppress(json.JSONDecodeError, UnicodeDecodeError):
        body = b""
        async for chunk in request.stream():
            body += chunk
            if len(body) > max_bytes:  # sin esperar a que llegue completo
                return {}
        if not body:
            return {}
        content_type = request.headers.get("content-type", "").lower()
        if not content_type.startswith("application/json"):
            return {}
        data = json.loads(body)
        if isinstance(data, dict):
            return data
    return {}
