"""Endpoints REST para el módulo de analíticas y telemetría de streams."""

from __future__ import annotations

import asyncio
import functools
import logging
from datetime import UTC, datetime, timedelta
from typing import Any

from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from bot_tv.database.repositories.base import to_utc_datetime
from bot_tv.visited import VisitError
from bot_tv.web.api.helpers import (
    STREAM_NOT_FOUND_MSG,
    BotUnavailableError,
    Endpoint,
    NotFoundError,
    _json_err,
    _json_ok,
    _parse_int_param,
    get_bot,
    require_own_stream,
)

LOGGER = logging.getLogger(__name__)

MSG_STREAM_REQUIRED = "Parámetro 'stream_id' requerido."
MSG_INTERNAL_ERROR = "Error interno del servidor."
MAX_INTERVAL_MINUTES = 1440
MAX_ANALYTICS_LIMIT = 100
MAX_MESSAGES_LIMIT = 200
DEFAULT_INTERVAL_MINUTES = 5
DEFAULT_ANALYTICS_LIMIT = 10
DEFAULT_MESSAGES_LIMIT = 100
SECONDS_PER_MINUTE = 60.0

_EVENT_DETAIL_LABELS: dict[str, tuple[str, str]] = {
    "raid": ("raid", "raids"),
    "subscription": ("sub", "subs"),
    "subscription_gift": ("regalo", "regalos"),
    "subscription_message": ("resub", "resubs"),
    "channel_points": ("canje", "canjes"),
}


def _safe_utc_datetime(value: Any) -> datetime | None:
    """Convierte datetime o string ISO a datetime UTC sin propagar errores."""
    if not isinstance(value, (datetime, str)):
        return None
    try:
        return to_utc_datetime(value)
    except ValueError, TypeError:
        return None


def _format_events_detail(event_summary: list[dict[str, Any]]) -> str:
    """Construye un resumen legible en español a partir de event_summary."""
    parts: list[str] = []
    for item in event_summary:
        event_type = str(item.get("event_type") or "").strip().lower()
        count = int(item.get("event_count") or 0)
        if not event_type or count <= 0:
            continue

        if event_type == "cheer":
            bits = int(item.get("total_metric_value") or 0)
            if bits > 0:
                unit = "bit" if bits == 1 else "bits"
                parts.append(f"{bits} {unit}")
            else:
                unit = "cheer" if count == 1 else "cheers"
                parts.append(f"{count} {unit}")
            continue

        if event_type == "channel_points":
            unit = "canje" if count == 1 else "canjes"
            reward_title = str(item.get("reward_title") or "").strip()
            if reward_title:
                parts.append(f"{count} {unit} ({reward_title})")
            else:
                parts.append(f"{count} {unit}")
            continue

        labels = _EVENT_DETAIL_LABELS.get(event_type)
        if labels is not None:
            singular, plural = labels
            parts.append(f"{count} {singular if count == 1 else plural}")
        else:
            parts.append(f"{count} {event_type}")

    return " · ".join(parts)


async def _open_source(request: Request) -> tuple[Any, str | None]:
    """De dónde se lee, y el directo que se pide, ya comprobado que es de ese canal.

    Con un canal en la dirección, lo guardado de ese canal, si la cuenta lo modera.
    """
    bot = get_bot(request)
    stream_id = _get_stream_param(request)
    if channel_id := request.path_params.get("channel"):
        other = await bot.moderated.open(channel_id)
        if stream_id is None or not await other.repo.has_stream(stream_id):
            raise NotFoundError(STREAM_NOT_FOUND_MSG)
        return other, stream_id
    if stream_id is not None:
        await require_own_stream(request, bot, stream_id)
    return bot.analytics_repo, stream_id


def _get_stream_param(request: Request) -> str | None:
    return (request.query_params.get("stream_id") or "").strip() or None


def _guarded(endpoint: Endpoint) -> Endpoint:
    """Un fallo inesperado queda en los registros y responde 500, sin detalles."""

    @functools.wraps(endpoint)
    async def guarded(request: Request) -> Response:
        try:
            return await endpoint(request)
        except BotUnavailableError, NotFoundError, VisitError:
            raise
        except Exception:
            LOGGER.exception("Error al consultar %s", request.url.path)
            return _json_err(MSG_INTERNAL_ERROR, status_code=500)

    return guarded


@_guarded
async def endpoint_analytics_chat_activity(request: Request) -> Response:
    """Obtiene la actividad del chat agrupada por intervalos temporales."""
    repo, stream_id = await _open_source(request)

    interval_minutes = _parse_int_param(
        request,
        "interval_minutes",
        DEFAULT_INTERVAL_MINUTES,
        min_val=1,
        max_val=MAX_INTERVAL_MINUTES,
        strict_min=True,
    )
    if isinstance(interval_minutes, JSONResponse):
        return interval_minutes

    activity = await repo.get_chat_activity(
        stream_id=stream_id,
        interval_minutes=interval_minutes,
    )
    return _json_ok(activity)


@_guarded
async def endpoint_analytics_top_chatters(request: Request) -> Response:
    """Obtiene los usuarios más activos del chat por sesión o período."""
    repo, stream_id = await _open_source(request)

    limit = _parse_int_param(
        request,
        "limit",
        DEFAULT_ANALYTICS_LIMIT,
        min_val=1,
        max_val=MAX_ANALYTICS_LIMIT,
        strict_min=True,
    )
    if isinstance(limit, JSONResponse):
        return limit

    since: datetime | None = None
    if stream_id is None:
        period = request.query_params.get("period", "24h").strip().lower()
        valid_periods = {"24h", "7d", "30d", "all"}
        if period not in valid_periods:
            return _json_err(
                "El parámetro 'period' debe ser uno de: '24h', '7d', '30d', 'all'."
            )

        now = datetime.now(UTC)
        if period == "24h":
            since = now - timedelta(hours=24)
        elif period == "7d":
            since = now - timedelta(days=7)
        elif period == "30d":
            since = now - timedelta(days=30)

    top_chatters = await repo.get_top_chatters(
        since=since,
        limit=limit,
        stream_id=stream_id,
    )
    return _json_ok(top_chatters)


@_guarded
async def endpoint_analytics_followers_growth(request: Request) -> Response:
    """Obtiene el crecimiento de seguidores agrupado por día, semana o mes."""
    bot = get_bot(request)
    repo = bot.analytics_repo

    period = request.query_params.get("period", "day").strip().lower()
    if period not in {"day", "week", "month"}:
        return _json_err(
            "El parámetro 'period' debe ser uno de: 'day', 'week', 'month'."
        )

    raw_since = request.query_params.get("since")
    since: datetime | None = None
    if raw_since and raw_since.strip():
        try:
            since = datetime.fromisoformat(raw_since.strip())
        except ValueError, TypeError:
            return _json_err("El parámetro 'since' debe ser una fecha ISO 8601 válida.")

    growth = await repo.get_followers_growth(
        period=period,
        since=since,
    )
    return _json_ok(growth)


@_guarded
async def endpoint_analytics_followers_events(request: Request) -> Response:
    """Obtiene los eventos de alta y baja de seguidores de una sesión."""
    repo, stream_id = await _open_source(request)
    if stream_id is None:
        return _json_err(MSG_STREAM_REQUIRED)

    data = await repo.get_session_follower_events(
        stream_id=stream_id,
    )
    return _json_ok(data)


@_guarded
async def endpoint_analytics_messages(request: Request) -> Response:
    """Obtiene mensajes de chat de una sesión con filtros y paginación."""
    repo, stream_id = await _open_source(request)
    if stream_id is None:
        return _json_err(MSG_STREAM_REQUIRED)

    raw_since = (request.query_params.get("since") or "").strip()
    since_dt: datetime | None = None
    if raw_since:
        try:
            since_dt = to_utc_datetime(raw_since)
        except ValueError, TypeError:
            return _json_err("Parámetro de fecha inválido.", status_code=400)

    raw_until = (request.query_params.get("until") or "").strip()
    until_dt: datetime | None = None
    if raw_until:
        try:
            until_dt = to_utc_datetime(raw_until)
        except ValueError, TypeError:
            return _json_err("Parámetro de fecha inválido.", status_code=400)

    user_id = (request.query_params.get("user_id") or "").strip() or None

    limit = _parse_int_param(
        request,
        "limit",
        DEFAULT_MESSAGES_LIMIT,
        min_val=1,
        max_val=MAX_MESSAGES_LIMIT,
        strict_min=True,
    )
    if isinstance(limit, JSONResponse):
        return limit

    offset = _parse_int_param(
        request,
        "offset",
        0,
        min_val=0,
        max_val=None,
        strict_min=False,
    )
    if isinstance(offset, JSONResponse):
        return offset

    result = await repo.get_session_messages(
        stream_id=stream_id,
        since=since_dt,
        until=until_dt,
        user_id=user_id,
        limit=limit,
        offset=offset,
    )
    return _json_ok(result)


@_guarded
async def endpoint_analytics_viewers_timeline(request: Request) -> Response:
    """Obtiene la curva temporal de espectadores para una transmisión."""
    repo, stream_id = await _open_source(request)
    if stream_id is None:
        return _json_err(MSG_STREAM_REQUIRED)

    timeline = await repo.get_viewer_timeline(stream_id=stream_id)
    return _json_ok(timeline)


@_guarded
async def endpoint_analytics_stream_events(request: Request) -> Response:
    """Obtiene el resumen y la línea de tiempo de eventos de una transmisión."""
    repo, stream_id = await _open_source(request)
    if stream_id is None:
        return _json_err(MSG_STREAM_REQUIRED)

    summary, timeline = await asyncio.gather(
        repo.get_stream_event_summary(stream_id),
        repo.get_stream_event_timeline(stream_id),
    )
    return _json_ok({"summary": summary, "timeline": timeline})


@_guarded
async def endpoint_analytics_stream_sessions(request: Request) -> Response:
    """Obtiene el listado cronológico de sesiones de transmisión del canal."""
    bot = get_bot(request)
    repo: Any = bot.analytics_repo
    if channel_id := request.path_params.get("channel"):
        repo = (await bot.moderated.open(channel_id)).repo

    limit = _parse_int_param(
        request,
        "limit",
        DEFAULT_ANALYTICS_LIMIT,
        min_val=1,
        max_val=MAX_ANALYTICS_LIMIT,
        strict_min=True,
    )
    if isinstance(limit, JSONResponse):
        return limit

    sessions = await repo.get_stream_sessions(limit=limit)
    return _json_ok(sessions)


@_guarded
async def endpoint_other_channel_overview(request: Request) -> Response:
    """Las cifras de un directo de otro canal, y cuánto de él se escuchó.

    Sin minutos escuchados no hay ritmo: un cero diría que nadie habló.
    """
    other, stream_id = await _open_source(request)
    data = await other.repo.get_overview(stream_id)
    messages, heard = data.pop("heard_messages"), data["heard_minutes"]
    data["messages_per_minute"] = round(messages / heard, 1) if heard else None
    return _json_ok(data)


@_guarded
async def endpoint_analytics_overview(request: Request) -> Response:
    """Consolida métricas clave para la sesión actual o más reciente."""
    bot = get_bot(request)
    repo = bot.analytics_repo

    stream_id = _get_stream_param(request)
    if stream_id is None:
        recent_sessions = await repo.get_stream_sessions(limit=1)
        session = recent_sessions[0] if recent_sessions else None
    else:
        session = await repo.get_stream_session_by_id(stream_id)
        if session is None:
            await require_own_stream(request, bot, stream_id)

    if session is None:
        return _json_ok(
            {
                "stream_id": None,
                "title": None,
                "category_name": None,
                "started_at": None,
                "ended_at": None,
                "duration_seconds": 0,
                "is_live": False,
                "peak_viewers": 0,
                "avg_viewers": None,
                "total_messages": 0,
                "messages_per_minute": 0.0,
                "total_events": 0,
                "event_summary": [],
                "events_detail": "",
                "new_followers": 0,
                "lost_followers": 0,
                "net_followers": 0,
            }
        )

    stream_id = str(session["stream_id"])
    started_at = _safe_utc_datetime(session.get("started_at"))
    ended_at = _safe_utc_datetime(session.get("ended_at"))
    duration_seconds = (
        max(0, int(((ended_at or datetime.now(UTC)) - started_at).total_seconds()))
        if started_at is not None
        else 0
    )

    (
        event_summary,
        total_messages,
        viewer_stats,
        followers_balance,
    ) = await asyncio.gather(
        repo.get_stream_event_summary(stream_id),
        repo.get_stream_message_count(stream_id),
        repo.get_viewer_stats(stream_id),
        repo.get_followers_balance(started_at, end_at=ended_at),
    )
    total_events = sum(int(item.get("event_count") or 0) for item in event_summary)

    peak_viewers = max(
        int(session.get("peak_viewers") or 0),
        viewer_stats.get("peak_viewers") or 0,
    )
    avg_viewers = viewer_stats.get("avg_viewers")
    messages_per_minute = (
        round(total_messages / (duration_seconds / SECONDS_PER_MINUTE), 1)
        if duration_seconds > 0
        else 0.0
    )

    overview_data = {
        "stream_id": stream_id,
        "title": session.get("title"),
        "category_name": session.get("category_name"),
        "started_at": session.get("started_at"),
        "ended_at": session.get("ended_at"),
        "duration_seconds": duration_seconds,
        "is_live": bool(session.get("is_live", False)),
        "peak_viewers": peak_viewers,
        "avg_viewers": avg_viewers,
        "total_messages": total_messages,
        "messages_per_minute": messages_per_minute,
        "total_events": total_events,
        "event_summary": event_summary,
        "events_detail": _format_events_detail(event_summary),
        "new_followers": followers_balance["new_followers"],
        "lost_followers": followers_balance["lost_followers"],
        "net_followers": followers_balance["net_followers"],
    }
    return _json_ok(overview_data)


# Bajo la dirección del canal abierto. Lo que falta aquí es solo del dueño del canal.
OTHER_CHANNEL_ANALYTICS = {
    "overview": endpoint_other_channel_overview,
    "chat_activity": endpoint_analytics_chat_activity,
    "top_chatters": endpoint_analytics_top_chatters,
    "viewers_timeline": endpoint_analytics_viewers_timeline,
    "stream_sessions": endpoint_analytics_stream_sessions,
    "messages": endpoint_analytics_messages,
    "followers_events": endpoint_analytics_followers_events,
}
