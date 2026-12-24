"""Conexiones en vivo: cada pantalla recibe los eventos del bot de su cuenta."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
from collections import OrderedDict
from dataclasses import asdict
from typing import TYPE_CHECKING, Any

from starlette.websockets import WebSocket, WebSocketDisconnect, WebSocketState

from bot_tv.events import (
    AgentResponseEvent,
    BotLogEvent,
    BotStatusEvent,
    ChatMessageEvent,
    ClipCreatedEvent,
    FollowerProgressEvent,
    FollowerSyncEvent,
    StreamOfflineEvent,
    StreamOnlineEvent,
    StreamUpdateEvent,
    TwitchBanEvent,
    TwitchChannelPointsRedeemEvent,
    TwitchChatClearEvent,
    TwitchChatClearUserEvent,
    TwitchCheerEvent,
    TwitchFollowEvent,
    TwitchIRCStatusEvent,
    TwitchMessageDeleteEvent,
    TwitchPredictionBeginEvent,
    TwitchPredictionEndEvent,
    TwitchPredictionLockEvent,
    TwitchPredictionProgressEvent,
    TwitchRaidEvent,
    TwitchSubscribeEvent,
    TwitchSubscriptionGiftEvent,
    TwitchSubscriptionMessageEvent,
    TwitchUnbanEvent,
    UserJoinEvent,
    UserNicknameUpdatedEvent,
    UserPartEvent,
    UserRoleUpdatedEvent,
    ViewerUpdateEvent,
    VisitedClearEvent,
    VisitedDeleteEvent,
    VisitedMessageEvent,
    VisitStatusEvent,
)
from bot_tv.utils.env import IDLE_SHUTDOWN_SECONDS, MAX_WS_CLIENTS
from bot_tv.web.files import read_build
from bot_tv.web.gate import WS_CLOSED_SESSION_CODE, get_session, read_session_key

if TYPE_CHECKING:
    from collections.abc import Callable, Collection
    from uuid import UUID

    from bot_tv.accounts import AppAccount, SessionStore
    from bot_tv.runtime import BotRuntime
    from bot_tv.runtimes import Runtimes

LOGGER = logging.getLogger(__name__)

WS_SEND_TIMEOUT_SECONDS = 2.0
WS_POLICY_VIOLATION_CODE = 1008
WS_GOING_AWAY_CODE = 1001
# Cada cuánto se comprueba que la entrada de una conexión siga abierta.
SESSION_CHECK_SECONDS = 5 * 60.0
MAX_SERIALIZED_CACHE_SIZE = 4096

# Mapeo tipo de evento Python → tipo de mensaje JSON
EVENT_TYPE_MAP: dict[type, str] = {
    ChatMessageEvent: "chat_message",
    UserJoinEvent: "user_join",
    UserPartEvent: "user_part",
    UserRoleUpdatedEvent: "user_role_updated",
    UserNicknameUpdatedEvent: "user_nickname_updated",
    StreamOnlineEvent: "stream_online",
    StreamOfflineEvent: "stream_offline",
    StreamUpdateEvent: "stream_update",
    ViewerUpdateEvent: "viewer_update",
    FollowerSyncEvent: "follower_sync",
    FollowerProgressEvent: "follower_progress",
    AgentResponseEvent: "agent_response",
    ClipCreatedEvent: "clip_created",
    BotLogEvent: "bot_log",
    BotStatusEvent: "bot_status",
    TwitchFollowEvent: "twitch_follow",
    TwitchRaidEvent: "twitch_raid",
    TwitchSubscribeEvent: "twitch_subscribe",
    TwitchSubscriptionGiftEvent: "twitch_sub_gift",
    TwitchSubscriptionMessageEvent: "twitch_sub_message",
    TwitchCheerEvent: "twitch_cheer",
    TwitchChannelPointsRedeemEvent: "twitch_points_redeem",
    TwitchPredictionBeginEvent: "prediction_begin",
    TwitchPredictionProgressEvent: "prediction_progress",
    TwitchPredictionLockEvent: "prediction_lock",
    TwitchPredictionEndEvent: "prediction_end",
    TwitchBanEvent: "twitch_ban",
    TwitchUnbanEvent: "twitch_unban",
    TwitchChatClearEvent: "twitch_chat_clear",
    TwitchChatClearUserEvent: "twitch_chat_clear_user",
    TwitchMessageDeleteEvent: "twitch_message_delete",
    TwitchIRCStatusEvent: "irc_status",
    VisitStatusEvent: "visit_status",
    VisitedMessageEvent: "visited_message",
    VisitedDeleteEvent: "visited_delete",
    VisitedClearEvent: "visited_clear",
}

# Tipos de eventos que se incluyen en el historial inicial al conectar
HISTORY_EVENT_TYPES: list[type] = [
    ChatMessageEvent,
    UserRoleUpdatedEvent,
    UserNicknameUpdatedEvent,
    StreamOnlineEvent,
    StreamOfflineEvent,
    StreamUpdateEvent,
    ViewerUpdateEvent,
    FollowerSyncEvent,
    AgentResponseEvent,
    ClipCreatedEvent,
    TwitchFollowEvent,
    TwitchRaidEvent,
    TwitchSubscribeEvent,
    TwitchSubscriptionGiftEvent,
    TwitchSubscriptionMessageEvent,
    TwitchCheerEvent,
    TwitchChannelPointsRedeemEvent,
    TwitchPredictionBeginEvent,
    TwitchPredictionEndEvent,
    TwitchBanEvent,
    TwitchUnbanEvent,
    TwitchChatClearEvent,
    TwitchChatClearUserEvent,
    TwitchMessageDeleteEvent,
    TwitchIRCStatusEvent,
]


def _serialize_dict(event: object) -> dict[str, Any] | None:
    """Convierte un evento en diccionario {"type": ..., "data": ...}."""
    event_type = type(event)
    type_name = EVENT_TYPE_MAP.get(event_type)
    if type_name is None:
        return None

    try:
        data = asdict(event)  # type: ignore[call-overload]
        return {"type": type_name, "data": data}
    except Exception:
        LOGGER.exception("Error al serializar evento %s", event_type.__name__)
        return None


def _serialize(event: object) -> str | None:
    """Serializa un evento a JSON. Retorna None si el tipo no está mapeado."""
    payload = _serialize_dict(event)
    if payload is None:
        return None

    try:
        return json.dumps(payload)
    except Exception:
        LOGGER.exception("Error al codificar JSON del evento %s", type(event).__name__)
        return None


async def _close(ws: WebSocket, code: int) -> None:
    """Cierra sin esperar demasiado: el otro lado puede haber desaparecido."""
    with contextlib.suppress(TimeoutError, WebSocketDisconnect, RuntimeError, OSError):
        await asyncio.wait_for(ws.close(code=code), WS_SEND_TIMEOUT_SECONDS)


async def _send(ws: WebSocket, message: str) -> bool:
    """Envía un mensaje, sin esperar demasiado. Retorna si llegó."""
    if ws.client_state != WebSocketState.CONNECTED:
        return False
    try:
        await asyncio.wait_for(ws.send_text(message), WS_SEND_TIMEOUT_SECONDS)
        return True
    except TimeoutError, WebSocketDisconnect, RuntimeError, OSError:
        LOGGER.debug("Fallo al enviar mensaje WebSocket; descartando cliente")
        return False


class _AccountScreens:
    """Las pantallas abiertas de una cuenta. Solo oyen al bot de esa cuenta."""

    def __init__(self, runtime: BotRuntime) -> None:
        self._runtime = runtime
        # Cada conexión, con la entrada que la abrió.
        self.sessions: dict[WebSocket, UUID] = {}
        # Caché acotada por id(evento) con ref fuerte para reutilizar en reconexiones
        self._serialized_cache: OrderedDict[int, tuple[object, str]] = OrderedDict()
        self._closing: set[asyncio.Task[None]] = set()
        for event_type in EVENT_TYPE_MAP:
            runtime.event_bus.subscribe(event_type, self._broadcast)

    def _serialize_cached(self, event: object) -> str | None:
        """Serializa un evento reutilizando JSON cacheado mientras siga en memoria."""
        event_id = id(event)
        cached = self._serialized_cache.get(event_id)
        if cached is not None and cached[0] is event:
            self._serialized_cache.move_to_end(event_id)
            return cached[1]

        serialized = _serialize(event)
        if serialized is None:
            return None

        self._serialized_cache[event_id] = (event, serialized)
        if len(self._serialized_cache) > MAX_SERIALIZED_CACHE_SIZE:
            self._serialized_cache.popitem(last=False)
        return serialized

    async def _broadcast(self, event: object) -> None:
        """Envía el evento serializado a las pantallas de la cuenta."""
        if self.sessions and (message := self._serialize_cached(event)) is not None:
            await self.send(message)

    async def send(self, message: str) -> None:
        """Envía a todas a la vez. Las que no responden se cortan, y vuelven solas."""
        screens = tuple(self.sessions)
        arrived = await asyncio.gather(*(_send(ws, message) for ws in screens))
        for ws, ok in zip(screens, arrived, strict=True):
            if not ok:
                self.cut(ws, WS_GOING_AWAY_CODE)

    def cut(self, ws: WebSocket, code: int) -> None:
        """Deja de recibir desde este momento, sin esperar a que cierre."""
        if self.sessions.pop(ws, None) is None:
            return
        task = asyncio.create_task(_close(ws, code))
        self._closing.add(task)
        task.add_done_callback(self._closing.discard)

    async def send_history(self, ws: WebSocket) -> bool:
        """Lo que ya pasó desde que el bot está en marcha, en un solo envío."""
        runtime = self._runtime
        all_events: list[object] = []
        for event_type in HISTORY_EVENT_TYPES:
            all_events.extend(runtime.event_bus.get_history(event_type))

        try:
            all_events.sort(key=lambda e: str(getattr(e, "timestamp", "")))
        except TypeError:
            LOGGER.exception("Error ordenando historial de eventos por timestamp")

        bot = runtime.bot
        if bot is not None and bot.irc is not None:
            all_events.extend(list(bot.irc.connected_users.values()))
            all_events.extend(list(bot.irc.parted_users.values()))
        all_events.append(runtime.status)
        all_events.append(runtime.visited.describe())

        items = [
            text
            for event in all_events
            if (text := self._serialize_cached(event)) is not None
        ]
        payload = f'{{"type":"history_batch","data":[{",".join(items)}]}}'
        return await _send(ws, payload)


class WebSocketManager:
    """Atiende las conexiones en vivo de todas las cuentas."""

    def __init__(self, runtimes: Runtimes, sessions: SessionStore) -> None:
        self._runtimes = runtimes
        self._sessions = sessions
        sessions.on_closed(self._cut)
        self._accounts: dict[UUID, _AccountScreens] = {}
        self._shutdown_callback: Callable[[], None] | None = None
        self._idle_task: asyncio.Task[None] | None = None
        # Lo primero que recibe cada conexión: con qué interfaz abrió este servidor. Una
        # pestaña abierta de antes nota así que la suya ya no es la misma.
        self._hello = json.dumps({"type": "hello", "data": {"build": read_build()}})

    @property
    def _is_empty(self) -> bool:
        return not any(screens.sessions for screens in self._accounts.values())

    def set_shutdown_callback(self, callback: Callable[[], None]) -> None:
        """Registra el callback para apagar el servidor cuando expira el idle timer."""
        self._shutdown_callback = callback
        if self._is_empty:
            self._schedule_idle_shutdown()

    def _cancel_idle_shutdown(self) -> None:
        if self._idle_task is not None and not self._idle_task.done():
            self._idle_task.cancel()
        self._idle_task = None

    def _schedule_idle_shutdown(self) -> None:
        if IDLE_SHUTDOWN_SECONDS <= 0 or self._shutdown_callback is None:
            return
        self._cancel_idle_shutdown()

        async def _wait_and_shutdown() -> None:
            await asyncio.sleep(IDLE_SHUTDOWN_SECONDS)
            if self._is_empty and self._shutdown_callback is not None:
                LOGGER.warning(
                    "Sin usuarios conectados durante %ds (IDLE_SHUTDOWN_SECONDS). "
                    "Apagando servidor automáticamente (modo bajo demanda)...",
                    IDLE_SHUTDOWN_SECONDS,
                )
                self._shutdown_callback()

        self._idle_task = asyncio.create_task(_wait_and_shutdown())

    async def broadcast_dev_reload(self) -> None:
        """Envía una señal dev_reload a todas las pantallas."""
        message = json.dumps({"type": "dev_reload"})
        for screens in tuple(self._accounts.values()):
            await screens.send(message)

    async def close_all(self) -> None:
        """Cierra activamente todas las conexiones WebSocket al apagar el servidor."""
        self._cancel_idle_shutdown()
        for screens in self._accounts.values():
            sockets = tuple(screens.sessions)
            screens.sessions.clear()
            for ws in sockets:
                if ws.client_state == WebSocketState.CONNECTED:
                    await _close(ws, WS_GOING_AWAY_CODE)

    def _screens_of(self, account: AppAccount) -> _AccountScreens:
        screens = self._accounts.get(account.id)
        if screens is None:
            screens = _AccountScreens(self._runtimes.get(account.id))
            self._accounts[account.id] = screens
        return screens

    async def handle(self, ws: WebSocket) -> None:
        """Atiende una conexión en vivo. `Gate` ya comprobó que tiene sesión."""
        session = get_session(ws)
        account = session.account
        screens = self._screens_of(account)
        if len(screens.sessions) >= MAX_WS_CLIENTS:
            LOGGER.warning(
                "Conexión WebSocket rechazada: la cuenta ya tiene %d.", MAX_WS_CLIENTS
            )
            await ws.close(code=WS_POLICY_VIOLATION_CODE)
            return

        await ws.accept()
        screens.sessions[ws] = session.id
        self._cancel_idle_shutdown()
        self._runtimes.someone_is_here(account)
        LOGGER.info("WebSocket conectado (%d de la cuenta)", len(screens.sessions))

        try:
            if not await _send(ws, self._hello) or not await screens.send_history(ws):
                return
            # Señal de fin de historial
            if await _send(ws, '{"type":"history_end"}'):
                # Mantener la conexión abierta hasta que el cliente desconecte
                await self._stay(ws)
        except WebSocketDisconnect, asyncio.CancelledError, OSError:
            pass
        except Exception:
            LOGGER.exception("Error en WebSocket handler")
        finally:
            screens.sessions.pop(ws, None)
            LOGGER.info(
                "WebSocket desconectado (%d de la cuenta)", len(screens.sessions)
            )
            if not screens.sessions:
                self._runtimes.nobody_is_here(account)
            if self._is_empty:
                self._schedule_idle_shutdown()

    async def _stay(self, ws: WebSocket) -> None:
        """Espera a que el navegador se vaya, o a que su entrada termine."""
        session_key = read_session_key(ws.scope)
        next_check = time.monotonic() + SESSION_CHECK_SECONDS
        while True:
            # El plazo no depende de que el navegador calle: enviar algo cada tanto
            # mantendría abierta una entrada que ya terminó.
            remaining = next_check - time.monotonic()
            if remaining > 0:
                with contextlib.suppress(TimeoutError):
                    await asyncio.wait_for(ws.receive_text(), remaining)
                continue
            # Pudo vencer, o cerrarla otra copia de la app.
            if await self._sessions.find(session_key) is None:
                await ws.close(code=WS_CLOSED_SESSION_CODE)
                return
            next_check = time.monotonic() + SESSION_CHECK_SECONDS

    def is_open(self, account_id: UUID) -> bool:
        """Si la cuenta tiene la app abierta en algún lado."""
        screens = self._accounts.get(account_id)
        return screens is not None and bool(screens.sessions)

    def count_open(self) -> int:
        return sum(bool(screens.sessions) for screens in self._accounts.values())

    def forget(self, account_id: UUID) -> None:
        """La cuenta ya no está: corta lo que tenga abierto y olvida a su bot."""
        if screens := self._accounts.pop(account_id, None):
            for ws in tuple(screens.sessions):
                screens.cut(ws, WS_CLOSED_SESSION_CODE)

    def _cut(self, session_ids: Collection[UUID]) -> None:
        """Se cerraron unas entradas: su conexión en vivo termina ya."""
        for screens in self._accounts.values():
            for ws, session_id in tuple(screens.sessions.items()):
                if session_id in session_ids:
                    screens.cut(ws, WS_CLOSED_SESSION_CODE)
