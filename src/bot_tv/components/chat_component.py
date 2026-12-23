from __future__ import annotations

import asyncio
import logging
import random
from datetime import datetime
from http import HTTPStatus
from typing import TYPE_CHECKING

import twitchio
from twitchio.ext import commands

from bot_tv.actions._helpers import BOT_NOT_MODERATOR_MSG
from bot_tv.events import ChatMessageEvent
from bot_tv.utils.colors import get_chatter_rgb

if TYPE_CHECKING:
    from bot_tv.bot import Bot

LOGGER = logging.getLogger(__name__)


_MAX_VERIFIED_CACHE = 2000


class ChatComponent(commands.Component):
    """Componente de chat: mensajes en consola + comandos generales."""

    def __init__(self, bot: Bot) -> None:
        self.bot = bot
        self._verified_avatars: set[str] = set()
        self._checked_follows: set[tuple[str, str]] = set()
        self._inflight_enrich: set[str] = set()
        self._enrich_sem = asyncio.Semaphore(5)
        self._tasks: set[asyncio.Task[None]] = set()

    async def component_teardown(self) -> None:
        """Cancela tareas en segundo plano al descargar el componente."""
        for task in list(self._tasks):
            if not task.done():
                task.cancel()
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)

    async def _enrich_and_persist(
        self,
        payload: twitchio.ChatMessage,
        user_id: str,
        username: str,
        display_name: str,
        msg_id: str | None,
        es_bot: bool,
    ) -> None:
        """Persiste datos en PostgreSQL y enriquece avatar/follow en segundo plano."""
        chatter = payload.chatter
        broadcaster_id = payload.broadcaster.id

        try:
            await self.bot.user_repo.upsert_user(
                user_id,
                username,
                display_name,
                cache=self.bot.ready_user_cache,
            )

            await self.bot.channel_user_repo.upsert_channel_user_roles(
                broadcaster_id,
                user_id,
                is_moderator=chatter.moderator,
                is_vip=chatter.vip,
                is_subscriber=chatter.subscriber,
                cache=self.bot.ready_user_cache,
            )

            if not es_bot:
                await self.bot.chat_repo.save_chat_message(
                    broadcaster_id,
                    user_id,
                    payload.text,
                    msg_id=msg_id,
                    # pyrefly: ignore [unexpected-keyword]
                    stream_id=self.bot.current_stream_id,
                )

            if user_id in self._inflight_enrich:
                return
            self._inflight_enrich.add(user_id)
            try:
                async with self._enrich_sem:
                    cache = self.bot.ready_user_cache
                    # Verificar avatar si aún no se tiene
                    profile_image_url = (
                        cache.get_profile_image_url(user_id)
                        if cache is not None
                        else await self.bot.user_repo.get_profile_image_url(user_id)
                    )
                    if (
                        profile_image_url is None
                        or user_id not in self._verified_avatars
                    ):
                        try:
                            fetched_users = await self.bot.fetch_users(
                                ids=[int(user_id)]
                            )
                            if fetched_users:
                                profile_image = fetched_users[0].profile_image
                                if profile_image:
                                    new_url = profile_image.url
                                    if new_url != profile_image_url:
                                        await self.bot.user_repo.set_profile_image_url(
                                            user_id,
                                            new_url,
                                            cache=self.bot.ready_user_cache,
                                        )
                                    if (
                                        len(self._verified_avatars)
                                        > _MAX_VERIFIED_CACHE
                                    ):
                                        self._verified_avatars.clear()
                                    self._verified_avatars.add(user_id)
                        except Exception:
                            LOGGER.debug(
                                "No se pudo obtener avatar para user_id=%s", user_id
                            )

                    # Verificar follow_info si no está en caché y no fue consultado aún
                    follow_key = (broadcaster_id, user_id)
                    cache = self.bot.ready_user_cache
                    cached_roles = (
                        cache.get_user_roles(user_id, broadcaster_id)
                        if cache is not None
                        else None
                    )
                    if (
                        not cached_roles or not cached_roles.get("followed_at")
                    ) and follow_key not in self._checked_follows:
                        if len(self._checked_follows) > _MAX_VERIFIED_CACHE:
                            self._checked_follows.clear()
                        self._checked_follows.add(follow_key)
                        try:
                            follow = await chatter.follow_info()
                            if follow and follow.followed_at:
                                await self.bot.channel_user_repo.set_user_follow_status(
                                    broadcaster_id,
                                    user_id,
                                    follow.followed_at.isoformat(),
                                    cache=self.bot.ready_user_cache,
                                )
                        except Exception:
                            LOGGER.debug(
                                "No se pudo consultar follow_info para user_id=%s",
                                user_id,
                            )
            finally:
                self._inflight_enrich.discard(user_id)

        except Exception:
            LOGGER.exception(
                "Error en enriquecimiento de mensaje en background para %s", username
            )

    @commands.Component.listener()
    async def event_message(self, payload: twitchio.ChatMessage) -> None:
        """Emite ChatMessageEvent de inmediato y delega la persistencia a background."""
        chatter = payload.chatter
        user_id = chatter.id
        username = chatter.name or user_id
        display_name = chatter.display_name or username
        cache = self.bot.ready_user_cache
        msg_id = getattr(payload, "id", None)

        es_bot = (user_id == self.bot.separate_bot_id) or (
            cache.is_user_bot(user_id) if cache is not None else False
        )
        nickname = cache.get_user_nickname(user_id) if cache is not None else None
        profile_image_url = (
            cache.get_profile_image_url(user_id) if cache is not None else None
        )

        hex_str = chatter.color.hex if chatter.color else None
        r, g, b = get_chatter_rgb(hex_str, username)

        if cache is not None:
            role = cache.get_display_role(
                user_id, payload.broadcaster.id, self.bot.separate_bot_id
            )
        elif user_id == payload.broadcaster.id:
            role = "Broadcaster"
        elif es_bot:
            role = "Bot"
        else:
            role = "Visita"

        # Extraer emotes nativos de Twitch desde los fragments del mensaje
        twitch_emotes: list[dict[str, str]] = []
        if hasattr(payload, "fragments"):
            for frag in payload.fragments:
                if frag.type == "emote" and frag.emote:
                    twitch_emotes.append({"id": frag.emote.id, "text": frag.text})

        # Emisión inmediata al EventBus (latencia < 1ms)
        await self.bot.event_bus.emit(
            ChatMessageEvent(
                id=msg_id,
                timestamp=datetime.now().isoformat(),
                user_id=user_id,
                username=username,
                display_name=display_name,
                nickname=nickname,
                color_rgb=(r, g, b),
                role=role,
                text=payload.text,
                channel_id=payload.broadcaster.id,
                is_bot=es_bot,
                is_moderator=chatter.moderator,
                is_vip=chatter.vip,
                is_subscriber=chatter.subscriber,
                emotes=twitch_emotes,
                profile_image_url=profile_image_url,
            )
        )

        # Delegar persistencia y llamadas externas a tarea asíncrona
        task = asyncio.create_task(
            self._enrich_and_persist(
                payload=payload,
                user_id=user_id,
                username=username,
                display_name=display_name,
                msg_id=msg_id,
                es_bot=es_bot,
            )
        )
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _reply(self, ctx: commands.Context, text: str) -> None:
        """Responde a quien usó el comando.

        El bot responde a nombre de la aplicación, que es lo que muestra su insignia. El
        streamer no puede llevarla, así que responde con su propia cuenta.
        """
        account_id = self.bot.account.user_id
        separate_bot_id = self.bot.separate_bot_id
        try:
            await ctx.channel.send_message(
                text,
                sender=account_id,
                token_for=None if separate_bot_id else account_id,
                reply_to_message_id=ctx.message.id if ctx.message else None,
            )
        except twitchio.HTTPException as e:
            if e.status != HTTPStatus.FORBIDDEN or not separate_bot_id:
                raise
            LOGGER.warning("%s No pudo responder.", BOT_NOT_MODERATOR_MSG)

    @commands.command()
    async def hola(self, ctx: commands.Context) -> None:
        """Saluda al usuario que invoca el comando.  ?hola"""
        await self._reply(ctx, f"¡Hola {ctx.chatter}!")

    @commands.command()
    async def eleccion(self, ctx: commands.Context, *opciones: str) -> None:
        """Elige aleatoriamente entre las opciones dadas.  ?eleccion <a> <b> ..."""
        await self._reply(
            ctx, f"Elegí: {random.choice(opciones)}" if opciones else "Dame opciones!"
        )

    async def component_command_error(
        self, payload: commands.CommandErrorPayload
    ) -> None:
        """Captura errores de comandos dentro de este componente."""
        error = payload.exception
        ctx = payload.context

        if isinstance(error, (commands.BadArgument, commands.MissingRequiredArgument)):
            LOGGER.warning(
                "Faltan argumentos o son inválidos en '?%s': %s",
                ctx.command.name if ctx.command else "?",
                error,
            )
            return

        LOGGER.exception(
            "Error no manejado en '?%s'",
            ctx.command.name if ctx.command else "?",
            exc_info=error,
        )
