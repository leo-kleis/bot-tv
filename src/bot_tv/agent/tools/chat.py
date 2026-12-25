from __future__ import annotations

import asyncio
import datetime
import logging
import math
from collections.abc import Mapping, Sequence
from typing import TYPE_CHECKING, Any

from bot_tv.agent.tools._helpers import (
    AgentToolFn,
    clamp_limit,
    describe_other_channel,
    format_user_details_row,
    format_user_display_name,
    handle_tool_error,
    normalize_iso_timestamp,
    normalize_role_filter,
    normalize_username,
    sanitize_untrusted_text,
)
from bot_tv.database.repositories.base import escape_like, to_utc_datetime
from bot_tv.utils.formatting import format_date

if TYPE_CHECKING:
    from bot_tv.agent.tools.channels import AskedChannel
    from bot_tv.bot import Bot
    from bot_tv.visited import OtherChannel

LOGGER = logging.getLogger(__name__)


def _format_messages(header: str, rows: Sequence[Mapping[str, Any]]) -> str:
    """Del más antiguo al más nuevo, marcados como texto de desconocidos."""
    lines: list[str] = []
    for r in reversed(rows):
        name = format_user_display_name(
            str(r["username"]), r.get("display_name"), r.get("nickname")
        )
        text = sanitize_untrusted_text(r.get("message"))
        lines.append(f"- [{format_date(r.get('timestamp'))}] {name}: {text}")
    body = "\n".join(lines)
    return f"{header}\n<untrusted_chat_data>\n{body}\n</untrusted_chat_data>"


def _format_stats(total: int, users: int, top: Sequence[Mapping[str, Any]]) -> str:
    lines = [
        f"Estadísticas del Chat:\n"
        f"Mensajes totales guardados: {total}\n"
        f"Usuarios únicos activos: {users}\n\n"
        "Top 5 usuarios más activos:"
    ]
    for idx, r in enumerate(top, 1):
        name = format_user_display_name(
            str(r["username"]), r.get("display_name"), r.get("nickname")
        )
        lines.append(f"{idx}. {name}: {r['msg_count']} mensajes")
    return "\n".join(lines)


async def _find_other_messages(
    other: OtherChannel, username: str | None, *, search: str | None, **filters: Any
) -> str:
    user_id: str | None = None
    if username:
        person = await other.find_person(username)
        if person is None:
            return f"No se encontró a '{username}' en {other.channel.login}."
        user_id = person["user_id"]
    rows = await other.repo.get_recent_messages(
        user_id=user_id,
        search=f"%{escape_like(search)}%" if search else None,
        **filters,
    )
    if not rows:
        return describe_other_channel(other) + "No hay mensajes con esos filtros."
    return _format_messages(
        describe_other_channel(other) + "Mensajes de chat encontrados:", rows
    )


def build_chat_tools(bot: Bot, asked: AskedChannel) -> list[AgentToolFn]:
    """Construye las herramientas relacionadas con la consulta del historial
    y estadísticas del chat.
    """

    async def get_chat_messages(
        username: str | None = None,
        search_term: str | None = None,
        role: str | None = None,
        hours_ago: float | None = None,
        since: str | None = None,
        until: str | None = None,
        limit: int = 20,
        channel: str | None = None,
    ) -> str:
        """Obtiene y busca mensajes de chat en el historial del canal.

        Permite aplicar filtros opcionales para buscar mensajes específicos por
        usuario, palabras clave, rol del usuario, antigüedad o rangos de fecha.

        Args:
            username: Filtrar mensajes por un nombre de usuario específico (opcional).
            search_term: Buscar mensajes que contengan este término (opcional).
            role: Filtrar mensajes por el rol del usuario en el canal.
                Valores permitidos: 'bot', 'moderator', 'vip', 'subscriber' (opcional).
            hours_ago: Buscar mensajes enviados en las últimas X horas (opcional).
            since: Fecha y hora de inicio en formato ISO 8601
                (ej: '2026-06-14T15:00:00') para buscar mensajes desde ese
                momento (opcional).
            until: Fecha y hora de fin en formato ISO 8601
                (ej: '2026-06-14T18:00:00') para buscar mensajes hasta ese
                momento (opcional).
            limit: Cantidad máxima de mensajes a retornar.
            channel: Usuario de Twitch del canal (opcional). Sin él, el elegido para
                esta pregunta. Los que se pueden consultar están en CANALES.
        """
        clean_username: str | None = None
        if username is not None and username.strip():
            clean_username, user_err = normalize_username(username)
            if user_err:
                return user_err

        clean_role, role_err = normalize_role_filter(role)
        if role_err:
            return role_err

        if hours_ago is not None and (not math.isfinite(hours_ago) or hours_ago <= 0):
            return "El parámetro 'hours_ago' debe ser un número mayor que 0."

        since_param, since_err = normalize_iso_timestamp(since, "since")
        if since_err:
            return since_err

        until_param, until_err = normalize_iso_timestamp(until, "until")
        if until_err:
            return until_err

        if hours_ago is not None:
            since_param = (
                datetime.datetime.now(datetime.UTC)
                - datetime.timedelta(hours=hours_ago)
            ).isoformat()

        clean_search = search_term.strip() if search_term else None
        if clean_search == "":
            clean_search = None

        try:
            safe_limit = clamp_limit(limit)
            if other := await asked.pick(channel):
                return await _find_other_messages(
                    other,
                    clean_username,
                    limit=safe_limit,
                    role=clean_role,
                    search=clean_search,
                    since=to_utc_datetime(since_param),
                    until=to_utc_datetime(until_param),
                )

            user_details = ""
            if clean_username:
                user_row = await bot.user_repo.get_user_detail_by_name(
                    clean_username, cache=bot.ready_user_cache
                )
                if not user_row:
                    return (
                        f"No se encontró al usuario '{clean_username}' "
                        "en la base de datos."
                    )
                user_details = format_user_details_row(user_row)

            rows = await bot.chat_repo.get_messages_with_filters(
                username=clean_username,
                role=clean_role,
                search_term=clean_search,
                since=since_param,
                until=until_param,
                limit=safe_limit,
            )

            if not rows:
                if user_details:
                    return (
                        f"Historial de chat para {user_details}:\n"
                        "No hay mensajes registrados."
                    )
                return (
                    "No se encontraron mensajes registrados en el chat "
                    "con los filtros indicados."
                )

            header = (
                f"Historial de chat para {user_details}:"
                if user_details
                else "Mensajes de chat encontrados:"
            )

            return _format_messages(header, rows)
        except Exception as exc:
            return handle_tool_error(LOGGER, "Error al obtener mensajes del chat", exc)

    async def get_chat_stats(channel: str | None = None) -> str:
        """Obtiene estadísticas generales del chat, incluyendo total de mensajes,
        usuarios únicos y top chatters.

        Args:
            channel: Usuario de Twitch del canal (opcional). Sin él, el elegido para
                esta pregunta. Los que se pueden consultar están en CANALES.
        """
        try:
            if other := await asked.pick(channel):
                stats = await other.get_chat_stats(limit=5)
                return describe_other_channel(other) + _format_stats(
                    stats["total_messages"], stats["unique_users"], stats["top"]
                )
            stats_row, top_rows = await asyncio.gather(
                bot.chat_repo.get_chat_stats(),
                bot.chat_repo.get_top_chatters(limit=5),
            )

            if not stats_row or stats_row["total_messages"] == 0:
                return "No hay estadísticas de chat registradas aún."

            return _format_stats(
                stats_row["total_messages"], stats_row["unique_users"], top_rows
            )
        except Exception as exc:
            return handle_tool_error(
                LOGGER, "Error al obtener estadísticas de chat", exc
            )

    return [
        get_chat_messages,
        get_chat_stats,
    ]
