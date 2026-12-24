"""Acciones para búsqueda de categorías y actualización de información del stream."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING

import twitchio

from bot_tv.actions._helpers import get_channel
from bot_tv.audit import Action, Actor

if TYPE_CHECKING:
    from bot_tv.audit.events import DetailValue
    from bot_tv.bot import Bot

LOGGER = logging.getLogger(__name__)


async def action_search_categories(bot: Bot, query: str) -> list[dict[str, str]]:
    """Busca categorías/juegos en Twitch por nombre."""
    clean_query = query.strip()
    if not clean_query:
        return []

    try:
        categories = await bot.search_categories(query=clean_query)
        results: list[dict[str, str]] = []
        for cat in categories:
            box_art = getattr(cat, "box_art_url", "")
            if not box_art and hasattr(cat, "box_art"):
                box_art = str(cat.box_art)
            results.append(
                {
                    "id": cat.id,
                    "name": cat.name,
                    "box_art_url": box_art or "",
                }
            )
        return results
    except Exception as e:
        LOGGER.error(
            "Error al buscar categorías en Twitch con query '%s': %s",
            clean_query,
            e,
        )
        return []


async def action_update_channel_info(
    bot: Bot,
    actor: Actor,
    title: str | None = None,
    category_id: str | None = None,
    *,
    by_agent: bool = False,
) -> str | None:
    """Actualiza el título y/o la categoría del canal en Twitch.

    Retorna por qué no se pudo, o None si se hizo.
    """
    title = title.strip() or None if title else None
    category_id = category_id.strip() or None if category_id else None
    if title is None and category_id is None:
        return "No se especificaron cambios de título o categoría."

    detail: dict[str, DetailValue] = {"by_agent": True} if by_agent else {}
    if title is not None:
        detail["title"] = title
    if category_id is not None:
        detail["category_id"] = category_id
    detail |= await _describe_previous(bot, title, category_id)

    async with bot.audit.action(
        actor, Action.UPDATE_STREAM, target=bot.broadcaster.username, detail=detail
    ) as step:
        try:
            await get_channel(bot).modify_channel(title=title, game_id=category_id)
        except twitchio.HTTPException as e:
            LOGGER.error(
                "Fallo al actualizar canal en Twitch (HTTP %s): %s", e.status, e
            )
            error = f"Error de Twitch (HTTP {e.status}): {e}"
            step.refuse(error)
            return error
        except Exception as e:
            LOGGER.exception("Error inesperado al actualizar canal en Twitch: %s", e)
            step.fail(type(e).__name__)
            return f"Error inesperado: {e}"
    LOGGER.info(
        "Información del canal actualizada en Twitch: title=%s, game_id=%s",
        title,
        category_id,
    )
    return None


async def _describe_previous(
    bot: Bot, title: str | None, category_id: str | None
) -> dict[str, DetailValue]:
    """Lo que había antes, para el registro. Sin respuesta, el cambio sigue igual."""
    try:
        info = await bot.fetch_channel(broadcaster_id=bot.broadcaster.user_id)
    except Exception as e:
        LOGGER.warning("No se supo qué título había antes: %s", type(e).__name__)
        return {}
    previous: dict[str, DetailValue] = {}
    if info and title is not None:
        previous["title_before"] = info.title
    if info and category_id is not None:
        previous["category_before"] = info.game_name
    return previous
