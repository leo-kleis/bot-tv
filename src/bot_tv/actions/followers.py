"""Acciones de sincronización de seguidores."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING

import twitchio

from bot_tv.actions.models import SyncFollowersResult
from bot_tv.audit import Action, Actor

if TYPE_CHECKING:
    from bot_tv.bot import Bot

LOGGER = logging.getLogger(__name__)


async def action_sync_followers(bot: Bot, actor: Actor) -> SyncFollowersResult:
    """Sincroniza los seguidores del canal."""
    from bot_tv.components.followers_component import FollowersComponent

    channel = bot.broadcaster.username
    component = bot.get_component("FollowersComponent")
    if not isinstance(component, FollowersComponent):
        LOGGER.error("Componente FollowersComponent no encontrado.")
        return SyncFollowersResult(channel, ok=False, error="Componente no disponible.")

    async with bot.audit.action(actor, Action.SYNC_FOLLOWERS, target=channel) as step:
        try:
            await component.check_and_sync()
        except Exception as e:
            LOGGER.exception("Error al sincronizar seguidores de %s", channel)
            # Ya hay una en curso, o Twitch no quiso.
            if isinstance(e, RuntimeError | twitchio.HTTPException):
                step.refuse(str(e))
            else:
                step.fail(type(e).__name__)
            return SyncFollowersResult(channel, ok=False, error=str(e))
    return SyncFollowersResult(channel, ok=True)
