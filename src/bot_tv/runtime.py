"""Inicia, vigila y detiene el bot de una cuenta. Si falla, la web sigue en pie."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import time
from collections.abc import AsyncGenerator
from typing import TYPE_CHECKING

import twitchio

from bot_tv.agent import TalkAgent
from bot_tv.auth import AccountRole, SessionExpiredError
from bot_tv.bot import Bot
from bot_tv.database import TokenRepository
from bot_tv.event_bus import EventBus
from bot_tv.events import (
    AgentResponseEvent,
    BotState,
    BotStatusEvent,
    ChatMessageEvent,
    TwitchChannelPointsRedeemEvent,
    TwitchCheerEvent,
    TwitchSubscriptionMessageEvent,
)
from bot_tv.utils.env import GEMINI_MODEL
from bot_tv.utils.network import check_twitch_connection
from bot_tv.visited import VisitedChat

if TYPE_CHECKING:
    from uuid import UUID

    import asyncpg

    from bot_tv.audit import AuditLog
    from bot_tv.auth import Account, AccountCredentials
    from bot_tv.config import ServerSettings, TwitchApp

LOGGER = logging.getLogger(__name__)

_FIRST_RETRY_SECONDS = 5.0
_MAX_RETRY_SECONDS = 300.0
# Si duró al menos esto, el próximo fallo es otro problema: se reintenta pronto.
_STABLE_RUN_SECONDS = 600.0

APP_CREDENTIALS_MISSING_MSG = (
    "Falta registrar la aplicación de Twitch en este servidor."
)
STOPPED_MSG = "La conexión con tu canal está detenida."
NO_ACCOUNTS_MSG = "Conecta tu cuenta de Streamer para empezar."
ONLY_BOT_MSG = (
    "La cuenta Bot sola no tiene un canal que mostrar. Conecta la de Streamer."
)


# Llevan algo que escribió la persona, y solo su usuario.
_WITH_TEXT = (
    TwitchChannelPointsRedeemEvent,
    TwitchCheerEvent,
    TwitchSubscriptionMessageEvent,
)


def _is_named(username: str | None, wanted: str) -> bool:
    return username is not None and username.lower() == wanted.lower()


class CannotStartError(Exception):
    """Falta algo que solo una persona puede resolver: no tiene sentido reintentar."""


class BotRuntime:
    """El bot de una cuenta, su agente y sus eventos.

    La web lo usa a través de `bot` y `agent`, que solo existen mientras está en marcha.
    """

    def __init__(
        self,
        account_id: UUID,
        database: asyncpg.Pool,
        settings: ServerSettings,
        audit: AuditLog,
    ) -> None:
        self.account_id = account_id
        self.settings = settings
        self.audit = audit
        self.database = database
        self.event_bus = EventBus()
        self.token_repo = TokenRepository(database)
        # Aparte del bot: también funciona sin un canal propio.
        self.visited = VisitedChat(
            account_id, database, settings, audit, self.token_repo, self.event_bus
        )
        self.status = BotStatusEvent(state=BotState.STOPPED, message=STOPPED_MSG)
        self.bot: Bot | None = None
        self.agent: TalkAgent | None = None
        self.expired_roles: set[AccountRole] = set()
        self._channel_id: str | None = None
        # None: nadie lo ha iniciado, o se detuvo a propósito.
        self._task: asyncio.Task[None] | None = None
        self._lock = asyncio.Lock()
        self._is_closed = False

    def is_expired(self, account: Account) -> bool:
        """Twitch dejó de aceptar los tokens de esta cuenta."""
        if account.role in self.expired_roles:
            return True
        # Al cerrarse, el bot olvida los tokens, y eso no dice nada de la cuenta.
        if self.bot is None or self.status.state is not BotState.RUNNING:
            return False
        return self.bot.current_token(account.user_id) is None

    @property
    def is_started(self) -> bool:
        """En marcha, o intentándolo. No si se detuvo a propósito."""
        return self._task is not None

    async def start(self) -> None:
        """Inicia el bot si no está en marcha."""
        async with self._lock:
            self._launch()

    async def wake(self) -> None:
        """Lo inicia si estaba detenido. Si falló, espera a que la persona decida."""
        async with self._lock:
            if self._task is None:
                self._launch()

    async def restart(self) -> None:
        """Detiene el bot si estaba en marcha y lo inicia con las cuentas actuales."""
        async with self._lock:
            if self._is_closed:
                return
            await self._cancel(BotState.STARTING)
            self._launch()

    @contextlib.asynccontextmanager
    async def stopped(self) -> AsyncGenerator[None]:
        """Detiene el bot, no deja que nadie lo inicie, y lo inicia al salir."""
        async with self._lock:
            await self._cancel(BotState.STOPPED, STOPPED_MSG)
            try:
                yield
            finally:
                self._launch()

    async def stop(self) -> None:
        """Detiene el bot y espera a que cierre todo lo que abrió."""
        async with self._lock:
            await self._cancel(BotState.STOPPED, STOPPED_MSG)

    async def close(self) -> None:
        """Lo detiene para siempre: después nadie lo vuelve a iniciar."""
        self._is_closed = True
        await self.visited.close(for_good=True)
        await self.stop()

    async def forget_person(self, user_id: str, username: str) -> None:
        """Borra lo que alguien escribió en el canal y en otros, y no lo guarda más."""
        bot = self.bot
        own_chat = bot.chat_repo.paused() if bot else contextlib.nullcontext()
        async with self.visited.paused(), own_chat:
            await self.visited.repo.forget(self.account_id, user_id, username)
        await self.visited.forget_person(user_id)
        if bot is not None:
            # También el apodo que recuerda el bot.
            bot.user_cache.set_nickname(user_id, None)
            bot.moderated.forget_people()
        if self.agent is not None:
            self.agent.clear_history()
        # Lo que ve una pantalla al volver, también con el bot detenido. Una respuesta
        # del agente pudo citar lo que escribió.
        self.event_bus.forget(
            lambda e: (
                isinstance(e, AgentResponseEvent)
                or (isinstance(e, ChatMessageEvent) and e.user_id == user_id)
                or (isinstance(e, _WITH_TEXT) and _is_named(e.username, username))
            )
        )

    def _launch(self) -> None:
        if self._is_closed:
            return
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._supervise(), name="bot-runtime")

    async def _cancel(self, state: BotState, message: str | None = None) -> None:
        # Cerrarlo tarda, y desde ya no está en marcha.
        await self._set_status(state, message)
        if self._task is not None and not self._task.done():
            self._task.cancel()
            await asyncio.wait({self._task})
            # Pudo avisar algo justo antes de detenerse.
            await self._set_status(state, message)
        self._task = None
        # Las cuentas de Twitch pudieron cambiar.
        await self.visited.close()

    async def _set_status(self, state: BotState, message: str | None = None) -> None:
        if (state, message) == (self.status.state, self.status.message):
            return
        self.status = BotStatusEvent(state=state, message=message)
        await self.event_bus.emit(self.status)

    async def _supervise(self) -> None:
        """Mantiene el bot en marcha: ante un fallo pasajero espera y lo reintenta."""
        delay = _FIRST_RETRY_SECONDS
        task = asyncio.current_task()
        while True:
            started = time.monotonic()
            await self._set_status(BotState.STARTING)
            try:
                await self._run()
                reason = "La conexión con Twitch se cerró."
            except CannotStartError as e:
                await self._set_status(BotState.STOPPED, str(e))
                return
            except SessionExpiredError as e:
                self.expired_roles.add(e.role)
                LOGGER.error("%s Hay que conectarla de nuevo.", e)
                await self._set_status(BotState.FAILED, f"{e} Conéctala de nuevo.")
                return
            except Exception as e:
                LOGGER.exception("El bot se detuvo por un error")
                reason = _describe(e)

            # Un error al cerrar reemplaza a la cancelación: sin esto, volvería a
            # iniciarse el bot que se acaba de detener.
            if task is not None and task.cancelling():
                return
            if time.monotonic() - started >= _STABLE_RUN_SECONDS:
                delay = _FIRST_RETRY_SECONDS
            LOGGER.warning("%s Se reintentará en %.0f s.", reason, delay)
            await self._set_status(
                BotState.FAILED, f"{reason} Se reintentará en unos momentos."
            )
            await asyncio.sleep(delay)
            delay = min(delay * 2, _MAX_RETRY_SECONDS)

    async def _load_credentials(
        self,
    ) -> tuple[TwitchApp, AccountCredentials, AccountCredentials | None]:
        """La aplicación de Twitch y las cuentas. La del bot es opcional."""
        twitch_app = self.settings.twitch_app
        if twitch_app is None:
            raise CannotStartError(APP_CREDENTIALS_MISSING_MSG)
        get_credentials = self.token_repo.get_credentials
        broadcaster = await get_credentials(self.account_id, AccountRole.BROADCASTER)
        bot = await get_credentials(self.account_id, AccountRole.BOT)
        if broadcaster is None:
            raise CannotStartError(NO_ACCOUNTS_MSG if bot is None else ONLY_BOT_MSG)
        return twitch_app, broadcaster, bot

    async def _run(self) -> None:
        """Una ejecución completa del bot: termina cuando este se cierra."""
        twitch_app, broadcaster, bot_account = await self._load_credentials()
        if not await check_twitch_connection():
            raise ConnectionError("No se pudo conectar con Twitch.")

        channel_id = broadcaster.account.user_id
        if self._channel_id not in (None, channel_id):
            # Otro canal: el historial en memoria era del anterior.
            self.event_bus.clear_history()
        self._channel_id = channel_id

        async with Bot(
            account_id=self.account_id,
            database=self.database,
            audit=self.audit,
            twitch_app=twitch_app,
            broadcaster=broadcaster.account,
            bot_account=bot_account.account if bot_account else None,
            event_bus=self.event_bus,
        ) as bot:
            await bot.load_credentials(*filter(None, (broadcaster, bot_account)))
            bot.moderated.visited = self.visited
            self.expired_roles.clear()

            agent = TalkAgent(bot, model=GEMINI_MODEL)
            await agent.initialize()
            bot.agent = agent
            ready = asyncio.create_task(self._announce_ready(bot, agent))
            try:
                # Sin adaptador: abriría otro servidor web, y los eventos llegan por
                # WebSocket.
                await bot.start(
                    with_adapter=False, load_tokens=False, save_tokens=False
                )
            finally:
                self.bot = self.agent = None
                ready.cancel()
                await agent.close()

    async def _announce_ready(self, bot: Bot, agent: TalkAgent) -> None:
        await bot.wait_until_ready()
        self.bot, self.agent = bot, agent
        await self._set_status(BotState.RUNNING)


def _describe(error: Exception) -> str:
    """Causa de un fallo en palabras, sin datos internos."""
    if isinstance(error, ConnectionError | TimeoutError | OSError):
        return "No se pudo conectar con Twitch."
    if isinstance(error, twitchio.HTTPException):
        if error.status in (400, 401, 403):
            return "Twitch rechazó las credenciales de la aplicación."
        return f"Twitch respondió con un error ({error.status})."
    return "La app dejó de escuchar tu canal por un error inesperado."
