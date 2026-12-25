from __future__ import annotations

import asyncio
import datetime
import logging
from collections.abc import Coroutine
from typing import TYPE_CHECKING, Any, Literal

import twitchio

from bot_tv.actions.stream import action_update_channel_info
from bot_tv.agent.tools._helpers import (
    MAX_VOD_LIMIT,
    AgentToolFn,
    AskerFn,
    clamp_limit,
    describe_other_channel,
    handle_tool_error,
    normalize_non_empty,
    sanitize_untrusted_text,
)
from bot_tv.utils.formatting import format_date, parse_twitch_duration

if TYPE_CHECKING:
    from bot_tv.agent.tools.channels import AskedChannel
    from bot_tv.bot import Bot

LOGGER = logging.getLogger(__name__)


async def _get_current_stream_field(
    bot: Bot,
    field: Literal["title", "game_name"],
    default: str,
) -> str:
    """Obtiene el título o categoría actual consultando stream activo o canal."""
    channel_id = bot.broadcaster.user_id
    streams = bot.fetch_streams(user_ids=[channel_id])
    async for stream in streams:
        val = getattr(stream, field, None)
        return val if val else default

    channel_info = await bot.fetch_channel(broadcaster_id=channel_id)
    if channel_info:
        val = getattr(channel_info, field, None)
        if val:
            return val
    return default


def build_stream_tools(
    bot: Bot, get_asker: AskerFn, asked: AskedChannel
) -> list[AgentToolFn]:
    """Construye las herramientas relacionadas con la gestión y consulta del stream."""
    channel_id = bot.broadcaster.user_id

    async def change_stream_title(new_title: str) -> str:
        """Cambia el título del stream actual del canal propio.

        Args:
            new_title: El nuevo título para el stream.
        """
        clean_title, title_err = normalize_non_empty(new_title, "new_title")
        if title_err or clean_title is None:
            return title_err or "El parámetro 'new_title' no puede estar vacío."

        try:
            asked.require_only_own()
            old_title = await _get_current_stream_field(
                bot,
                "title",
                "Desconocido (Stream offline o sin título)",
            )

            error = await action_update_channel_info(
                bot, get_asker(), title=clean_title, by_agent=True
            )
            if error:
                return f"Error al cambiar el título: {error}"
            return (
                f"Título cambiado con éxito.\n"
                f"Antes: '{old_title}'\n"
                f"Después: '{clean_title}'"
            )
        except Exception as exc:
            return handle_tool_error(
                LOGGER,
                "Error al cambiar título del stream",
                exc,
                prefix="Error al cambiar el título",
            )

    async def change_stream_category(category_name: str) -> str:
        """Cambia la categoría/juego del stream actual del canal propio.

        Args:
            category_name: El nombre de la nueva categoría o juego en Twitch.
        """
        clean_category, cat_err = normalize_non_empty(category_name, "category_name")
        if cat_err or clean_category is None:
            return cat_err or "El parámetro 'category_name' no puede estar vacío."

        try:
            asked.require_only_own()
            games = await bot.fetch_games(names=[clean_category])
            if not games:
                return (
                    f"No se pudo encontrar la categoría '{clean_category}' "
                    "en Twitch. Verifica el nombre."
                )

            target_game = games[0]
            game_id = target_game.id
            resolved_name = target_game.name

            old_category = await _get_current_stream_field(
                bot, "game_name", "Desconocida"
            )

            error = await action_update_channel_info(
                bot, get_asker(), category_id=game_id, by_agent=True
            )
            if error:
                return f"Error al cambiar la categoría: {error}"
            return (
                f"Categoría cambiada con éxito.\n"
                f"Antes: '{old_category}'\n"
                f"Después: '{resolved_name}'"
            )
        except Exception as exc:
            return handle_tool_error(
                LOGGER,
                "Error al cambiar categoría del stream",
                exc,
                prefix="Error al cambiar la categoría",
            )

    async def get_stream_info(channel: str | None = None) -> str:
        """Obtiene información sobre el stream actual del canal.

        Retorna título, categoría y cantidad de espectadores actuales.

        Args:
            channel: Usuario de Twitch del canal (opcional). Sin él, el elegido para
                esta pregunta. Los que se pueden consultar están en CANALES.
        """
        try:
            other = await asked.pick(channel)
            asked_id = other.channel.channel_id if other else channel_id
            name = f"El canal {other.channel.login}" if other else "El canal"
            streams = bot.fetch_streams(user_ids=[asked_id])
            async for stream in streams:
                return (
                    f"{name} está EN VIVO.\n"
                    f"Título: '{sanitize_untrusted_text(stream.title)}'\n"
                    f"Categoría: '{sanitize_untrusted_text(stream.game_name)}'\n"
                    f"Espectadores: {stream.viewer_count}"
                )

            channel_info = await bot.fetch_channel(broadcaster_id=asked_id)
            if channel_info:
                title = sanitize_untrusted_text(channel_info.title)
                category = sanitize_untrusted_text(channel_info.game_name)
                return (
                    f"{name} está OFFLINE.\n"
                    f"Último título: '{title}'\n"
                    f"Última categoría: '{category}'"
                )
            return "No se pudo obtener la información del canal."
        except Exception as exc:
            return handle_tool_error(
                LOGGER,
                "Error al obtener información de stream",
                exc,
                prefix="Error al consultar información de stream",
            )

    async def get_history_vod_streams(
        game_name: str | None = None,
        period: Literal["all", "day", "week", "month"] = "all",
        sort: Literal["time", "trending", "views"] = "time",
        limit: int = 5,
        channel: str | None = None,
    ) -> str:
        """Obtiene un historial de los streams (directos) pasados del canal a través
        de los VODs guardados en Twitch, detallando su fecha, duración y total
        de mensajes.

        Args:
            game_name: Filtrar streams que pertenezcan a este juego o categoría
                (opcional).
            period: El período para buscar streams.
                Valores válidos: 'all', 'day', 'week', 'month' (por defecto: 'all').
            sort: El orden para los streams.
                Valores válidos: 'time' (por fecha), 'trending', 'views'
                (por reproducciones) (por defecto: 'time').
            limit: Cantidad de streams pasados a retornar.
            channel: Usuario de Twitch del canal (opcional). Sin él, el elegido para
                esta pregunta. Los que se pueden consultar están en CANALES.
        """
        try:
            safe_limit = clamp_limit(limit, maximum=MAX_VOD_LIMIT)
            other = await asked.pick(channel)
            chat = other.repo if other else bot.chat_repo

            game_id: str | None = None
            clean_game = game_name.strip() if game_name else None
            if clean_game:
                games = await bot.fetch_games(names=[clean_game])
                if not games:
                    return f"No se encontró la categoría '{clean_game}' en Twitch."
                game_id = games[0].id

            # pyrefly: ignore [missing-attribute]
            videos: list[twitchio.Video] = await bot.fetch_videos(
                user_id=other.channel.channel_id if other else channel_id,
                type="archive",
                period=period,
                sort=sort,
                game_id=game_id,
            )
            if not videos:
                return (
                    "No se encontraron streams pasados (VODs) en Twitch "
                    "con los filtros indicados."
                )

            recent_videos = videos[:safe_limit]

            video_ranges: list[tuple[twitchio.Video, str, str]] = []
            count_tasks: list[Coroutine[Any, Any, int]] = []
            for video in recent_videos:
                duration_secs = parse_twitch_duration(video.duration)
                duration = datetime.timedelta(seconds=duration_secs)
                start_utc = video.created_at.isoformat()
                end_utc = (video.created_at + duration).isoformat()
                video_ranges.append((video, start_utc, end_utc))
                count_tasks.append(chat.get_message_count_in_range(start_utc, end_utc))

            msg_counts = await asyncio.gather(*count_tasks)

            header = describe_other_channel(other) if other else ""
            lines = [f"{header}Últimos {len(recent_videos)} streams encontrados:"]
            for idx, ((video, start_utc, end_utc), msg_count) in enumerate(
                zip(video_ranges, msg_counts, strict=True), 1
            ):
                start_local = format_date(start_utc)
                end_local = format_date(end_utc)

                lines.append(
                    f"{idx}. Título: '{sanitize_untrusted_text(video.title)}'\n"
                    f"   Inicio: {start_local} (Local)\n"
                    f"   Fin: {end_local} (Local)\n"
                    f"   Duración: {video.duration}\n"
                    f"   Mensajes en chat: {msg_count}\n"
                    f"   VOD: {video.url}"
                )

            return "\n\n".join(lines)
        except Exception as exc:
            return handle_tool_error(
                LOGGER,
                "Error al obtener streams pasados",
                exc,
                prefix="Error al consultar streams pasados",
            )

    return [
        change_stream_title,
        change_stream_category,
        get_stream_info,
        get_history_vod_streams,
    ]
