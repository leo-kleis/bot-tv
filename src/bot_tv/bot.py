from __future__ import annotations

import asyncio
import contextlib
import logging
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

import asyncpg
import twitchio
from twitchio.authentication import ManagedHTTPClient
from twitchio.ext import commands

from bot_tv.auth import (
    Account,
    AccountCredentials,
    SessionExpiredError,
)
from bot_tv.auth.subscriptions import channel_subscriptions
from bot_tv.components.chat_component import ChatComponent
from bot_tv.components.clip_component import ClipComponent
from bot_tv.components.followers_component import FollowersComponent
from bot_tv.components.stream_component import StreamComponent
from bot_tv.components.twitch_events_component import TwitchEventsComponent
from bot_tv.context import AccountContext
from bot_tv.database import (
    AnalyticsRepository,
    ChannelUserRepository,
    ChatRepository,
    OwnershipRepository,
    SettingsRepository,
    TokenRepository,
    UserMemoryCache,
    UserRepository,
)
from bot_tv.event_bus import EventBus
from bot_tv.irc import TwitchIRCClient

if TYPE_CHECKING:
    from uuid import UUID

    from twitchio.eventsub import SubscriptionPayload

    from bot_tv.agent.client import TalkAgent
    from bot_tv.audit import AuditLog
    from bot_tv.config import TwitchApp

LOGGER = logging.getLogger(__name__)

# Cada cuánto se le pregunta a Twitch si sigue enviando los eventos, y cuántas veces
# seguidas tienen que faltar: a la primera, la librería puede estar reconectando.
_EVENTS_CHECK_SECONDS = 30.0
_MAX_MISSED_CHECKS = 2


class Bot(commands.Bot):
    """Escucha y atiende el canal del streamer.

    Usa la cuenta del bot si está conectada; si no, la del mismo streamer. Los eventos
    llegan por una conexión propia de cada cuenta, no de la aplicación.
    """

    def __init__(
        self,
        *,
        account_id: UUID,
        database: asyncpg.Pool,
        audit: AuditLog,
        twitch_app: TwitchApp,
        broadcaster: Account,
        bot_account: Account | None,
        event_bus: EventBus,
    ) -> None:
        self.database = database
        self.audit = audit
        self.broadcaster = broadcaster
        self.bot_account = bot_account
        # La cuenta con que la app lee, escribe y modera.
        self.account = bot_account or broadcaster
        self.event_bus = event_bus
        self._irc_task: asyncio.Task[None] | None = None
        self._preload_task: asyncio.Task[None] | None = None
        self._watch_task: asyncio.Task[None] | None = None
        self._close_task: asyncio.Task[None] | None = None
        # Eventos que Twitch aceptó enviar, con la cuenta que pidió cada uno.
        self._listening: set[tuple[str, str]] = set()
        # Conexiones que abrió este bot. Otra copia de la app tiene las suyas.
        self._event_sessions: set[str] = set()
        self._cache_ready: bool = False
        self.irc: TwitchIRCClient | None = None
        self.agent: TalkAgent | None = None

        self.current_stream_id: str | None = None

        # Todo lo que este bot lee o guarda es de esta cuenta y de este canal.
        self.context = context = AccountContext(account_id, broadcaster.user_id)
        self.user_cache = UserMemoryCache(context)
        self.token_repo = TokenRepository(database)
        self.user_repo = UserRepository(database, context)
        self.chat_repo = ChatRepository(database, context)
        self.channel_user_repo = ChannelUserRepository(database, context)
        self.settings_repo = SettingsRepository(database, context)
        self.analytics_repo = AnalyticsRepository(database, context)
        self.ownership_repo = OwnershipRepository(database, context)

        super().__init__(
            client_id=twitch_app.client_id,
            client_secret=twitch_app.client_secret,
            bot_id=self.account.user_id,
            owner_id=broadcaster.user_id,
            prefix="?",
        )

    @property
    def separate_bot_id(self) -> str | None:
        """Cuenta del bot, solo si es distinta del streamer."""
        return self.bot_account.user_id if self.bot_account else None

    @property
    def twitch_http(self) -> ManagedHTTPClient:
        """Retorna el cliente HTTP gestionado de TwitchIO."""
        return self._http

    def get_component(self, name: str) -> commands.Component | None:
        """Retorna un componente registrado por nombre."""
        return super().get_component(name)

    @property
    def ready_user_cache(self) -> UserMemoryCache | None:
        """Retorna la caché en memoria solo tras completar la precarga inicial."""
        return self.user_cache if self._cache_ready else None

    async def _preload_user_cache(self) -> None:
        """Precarga usuarios y roles en memoria sin bloquear el arranque."""
        try:
            await self.user_repo.preload_cache(self.user_cache)
            self._cache_ready = True
        except asyncio.CancelledError:
            raise
        except Exception:
            LOGGER.exception(
                "Error al precargar caché de usuarios; "
                "se continuará operando contra PostgreSQL."
            )

    async def setup_hook(self) -> None:
        """Registra los componentes del bot."""
        await self.add_component(ChatComponent(self))
        await self.add_component(FollowersComponent(self))
        await self.add_component(ClipComponent(self))
        await self.add_component(StreamComponent(self))
        await self.add_component(TwitchEventsComponent(self))
        await self.listen_to_channel()
        self._watch_task = asyncio.create_task(self._watch_events())

    async def listen_to_channel(self) -> None:
        """Pide los eventos del canal. Sin el chat no hay app; lo demás puede faltar."""
        pending = channel_subscriptions(self.broadcaster.user_id, self.account.user_id)
        # El primero de cada cuenta abre su conexión, y los demás la comparten.
        opened: set[str] = set()
        rest: list[tuple[SubscriptionPayload, str]] = []
        for payload, account_id in pending:
            if account_id in opened:
                rest.append((payload, account_id))
                continue
            opened.add(account_id)
            await self._subscribe(payload, account_id)
        results = await asyncio.gather(
            *(self._subscribe(payload, account_id) for payload, account_id in rest),
            return_exceptions=True,
        )
        for (payload, _), result in zip(rest, results, strict=True):
            if isinstance(result, twitchio.HTTPException):
                LOGGER.error(
                    "Twitch no dejó escuchar %s (HTTP %s).", payload.type, result.status
                )
            elif isinstance(result, BaseException):
                raise result

    async def _subscribe(self, payload: SubscriptionPayload, account_id: str) -> None:
        # Sin `as_bot=False`, TwitchIO pide varios eventos con la cuenta del bot.
        await self.subscribe_websocket(payload, token_for=account_id, as_bot=False)
        self._listening.add((payload.type, account_id))

    async def _missing_events(self) -> set[str]:
        """Eventos aceptados que Twitch ya no envía por las conexiones abiertas."""
        active: set[tuple[str, str]] = set()
        for account_id in {account_id for _, account_id in self._listening}:
            answer = await self.fetch_eventsub_subscriptions(token_for=account_id)
            async for item in answer.subscriptions:
                is_mine = item.transport.session_id in self._event_sessions
                if item.status == "enabled" and is_mine:
                    active.add((item.type, account_id))
        return {kind for kind, _ in self._listening - active}

    async def _watch_events(self) -> None:
        """Cierra el bot si dejó de recibir eventos: `BotRuntime` lo inicia de nuevo.

        Tras algunos cortes, TwitchIO no vuelve a pedir los eventos ni lo avisa. Se le
        pregunta a Twitch porque lo que recuerda la librería puede estar viejo.
        """
        missed = 0
        while missed < _MAX_MISSED_CHECKS:
            await asyncio.sleep(_EVENTS_CHECK_SECONDS)
            if any(self.current_token(who) is None for _, who in self._listening):
                LOGGER.warning("Twitch dejó de aceptar la sesión de una cuenta.")
                break
            try:
                missing = await self._missing_events()
            except Exception as e:
                # Sin respuesta no se sabe si faltan: se pregunta en la próxima vuelta.
                LOGGER.debug("No se pudo revisar los eventos: %s", type(e).__name__)
                continue
            missed = missed + 1 if missing else 0
            if missing:
                LOGGER.warning(
                    "Twitch no está enviando: %s", ", ".join(sorted(missing))
                )
        # En otra tarea: cerrar cancela esta.
        self._close_task = asyncio.create_task(self.close())

    async def load_credentials(self, *credentials: AccountCredentials) -> None:
        """Entrega a TwitchIO los tokens de las cuentas; desde ahí los renueva solo."""
        for item in credentials:
            try:
                await self.add_token(item.token, item.refresh)
            except twitchio.InvalidTokenException:
                # Sin encadenar el original: su mensaje incluye el token.
                raise SessionExpiredError(item.account.role) from None

    async def event_token_refreshed(
        self, payload: twitchio.TokenRefreshedPayload
    ) -> None:
        """Guarda cada renovación: Twitch puede cambiar también el de renovar."""
        try:
            await self.token_repo.update_tokens(
                self.context.account_id,
                payload.user_id,
                payload.token,
                payload.refresh_token,
                payload.scopes.selected,
            )
        except Exception as e:
            LOGGER.error("No se pudo guardar la renovación de un token: %s", e)

    async def save_tokens(self, path: str | None = None, /) -> None:
        """No escribe .tio.tokens.json: los tokens solo se guardan en la base."""

    def current_token(self, user_id: str) -> str | None:
        """Token vigente de una cuenta; None si Twitch dejó de aceptarlo."""
        data = self.tokens.get(user_id)
        return data["token"] if data else None

    async def get_channels(self) -> list[dict[str, str]]:
        """Canales que el bot atiende: hoy, el del streamer."""
        return [
            {
                "user_id": self.broadcaster.user_id,
                "username": self.broadcaster.username,
            }
        ]

    async def event_websocket_welcome(self, payload: twitchio.WebsocketWelcome) -> None:
        """Se ejecuta cuando el websocket de EventSub se conecta con éxito."""
        self._event_sessions.add(payload.id)
        LOGGER.info("Conexión con EventSub (Chat/Eventos) establecida con éxito.")

    async def event_ready(self) -> None:
        """Se ejecuta cuando el bot se conecta correctamente."""
        if not self._cache_ready and (
            self._preload_task is None or self._preload_task.done()
        ):
            self._preload_task = asyncio.create_task(self._preload_user_cache())
        LOGGER.info(
            "Conectado como %s en el canal %s",
            self.account.username,
            self.broadcaster.username,
        )

        self.irc = TwitchIRCClient(
            bot=self,
            database=self.database,
            bot_username=self.account.username,
            get_token=lambda: self.current_token(self.account.user_id),
            canales=[self.broadcaster.username],
        )
        self._irc_task = asyncio.create_task(self.irc.connect())
        try:
            await asyncio.wait_for(self.irc.connected_event.wait(), timeout=15.0)
        except TimeoutError:
            LOGGER.warning("Continuando arranque sin esperar más al IRC.")

        self.dispatch("bot_fully_connected")

    async def close(self, **options: Any) -> None:
        """Cancela tareas pendientes antes de cerrar el bot."""
        if self.current_stream_id is not None:
            stream_id = self.current_stream_id
            self.current_stream_id = None
            try:
                await self.analytics_repo.close_session(
                    stream_id,
                    datetime.now(UTC),
                    "graceful_shutdown",
                )
            except Exception as e:
                LOGGER.warning("Error al cerrar sesión en shutdown: %s", e)

        if self._watch_task is not None:
            self._watch_task.cancel()

        if self._preload_task and not self._preload_task.done():
            self._preload_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._preload_task

        if self.agent is not None:
            await self.agent.close()

        await self.chat_repo.close()

        if self._irc_task and not self._irc_task.done():
            if self.irc:
                self.irc._running = False
            self._irc_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._irc_task
        if self.irc is not None:
            await self.irc.close()

        # TwitchIO no cancela los intentos de reconexión: abrirían otra al terminar.
        for sockets in self._websockets.values():
            for socket in sockets.values():
                for task in socket._connection_tasks:
                    task.cancel()
        await super().close(**options)

    async def event_message(self, payload: twitchio.ChatMessage) -> None:
        """Atiende los comandos del chat. Los del streamer también, si no hay bot."""
        if payload.chatter.id == self.separate_bot_id or payload.source_broadcaster:
            return
        await self.process_commands(payload)

    async def event_command_error(self, payload: commands.CommandErrorPayload) -> None:
        """Maneja los errores globalmente (evitando el log doble de TwitchIO)."""
        error = payload.exception

        if isinstance(error, commands.CommandNotFound):
            return

        if isinstance(error, (commands.MissingRequiredArgument, commands.BadArgument)):
            return

        ctx = payload.context
        nombre_comando = ctx.command.name if ctx.command else "?"
        LOGGER.exception(
            "[BOT] Error global no manejado en '?%s'", nombre_comando, exc_info=error
        )
