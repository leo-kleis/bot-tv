from __future__ import annotations

import logging
from datetime import datetime
from typing import TYPE_CHECKING

import twitchio
from twitchio.ext import commands

from bot_tv.events import ClipCreatedEvent
from bot_tv.utils.colors import AMARILLO, RESET, VERDE

if TYPE_CHECKING:
    from bot_tv.bot import Bot

LOGGER = logging.getLogger(__name__)


class ClipComponent(commands.Component):
    """Componente encargado de crear clips del stream como broadcaster."""

    def __init__(self, bot: Bot) -> None:
        self.bot = bot
        self._clip_en_progreso = False

    async def hacer_clip(self) -> ClipCreatedEvent:
        """Llama a la API de Twitch para crear un clip y emite ClipCreatedEvent.

        Si no se puede, falla con un mensaje que se puede mostrar.
        """
        if self._clip_en_progreso:
            raise RuntimeError("Ya hay un clip creándose en este momento.")

        self._clip_en_progreso = True
        try:
            LOGGER.info("%sCreando clip...%s", AMARILLO, RESET)

            # Verificar si el stream está online
            from bot_tv.components.stream_component import StreamComponent

            stream_comp = self.bot.get_component("StreamComponent")
            if (
                isinstance(stream_comp, StreamComponent)
                and not stream_comp._stream_online
            ):
                raise ValueError("El canal no está en vivo.")

            channel = self.bot.broadcaster
            canal_user = twitchio.PartialUser(
                id=channel.user_id, name=channel.username, http=self.bot.twitch_http
            )
            # El token es el del streamer: es el que tiene el permiso clips:edit.
            clip = await canal_user.create_clip(token_for=channel.user_id)
            url = clip.edit_url or f"https://clips.twitch.tv/{clip.id}"
            LOGGER.info("%s¡Clip creado con éxito!%s URL: %s", VERDE, RESET, url)

            event = ClipCreatedEvent(
                timestamp=datetime.now().isoformat(),
                url=url,
                broadcaster_name=channel.username,
            )
            await self.bot.event_bus.emit(event)
            return event
        finally:
            self._clip_en_progreso = False
