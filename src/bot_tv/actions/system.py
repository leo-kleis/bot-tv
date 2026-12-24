"""Creación de clips."""

from __future__ import annotations

import asyncio
import logging
from typing import TYPE_CHECKING

import twitchio

from bot_tv.audit import Action, Actor

if TYPE_CHECKING:
    from bot_tv.bot import Bot
    from bot_tv.events import ClipCreatedEvent

LOGGER = logging.getLogger(__name__)

_CLIP_TIMEOUT_SECONDS = 15


async def action_create_clip(bot: Bot, actor: Actor) -> ClipCreatedEvent | str:
    """Dispara la creación de un clip vía el ClipComponent y retorna el resultado."""
    from bot_tv.components.clip_component import ClipComponent

    component = bot.get_component("ClipComponent")
    if not isinstance(component, ClipComponent):
        LOGGER.error("ClipComponent no encontrado.")
        return "Componente ClipComponent no disponible."

    async with bot.audit.action(
        actor, Action.CREATE_CLIP, target=bot.broadcaster.username
    ) as step:
        try:
            event = await asyncio.wait_for(
                component.hacer_clip(), timeout=_CLIP_TIMEOUT_SECONDS
            )
        except TimeoutError:
            step.fail("TimeoutError")
            return "Timeout: el clip tardó demasiado."
        except (RuntimeError, ValueError, twitchio.HTTPException) as e:
            LOGGER.error("No se creó el clip: %s", e)
            error = f"Error al crear el clip: {e}"
            step.refuse(error)
            return error
        except Exception as e:
            LOGGER.exception("Error inesperado al crear el clip: %s", e)
            step.fail(type(e).__name__)
            return "Error al crear el clip: fallo al crear el clip en Twitch"
        step.detail["url"] = event.url.removesuffix("/edit")
        return event
