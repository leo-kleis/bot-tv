"""Conexión con Twitch para otro canal, aparte de la del canal propio.

Va aparte para que nada de afuera pueda llegar a los componentes, al historial ni al
agente del canal propio.
"""

from __future__ import annotations

import contextlib
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING, Any

import twitchio
from twitchio import eventsub

from bot_tv.auth import AccountCredentials, SessionExpiredError
from bot_tv.listening import EventWatch, cancel_reconnections

if TYPE_CHECKING:
    from uuid import UUID

    from bot_tv.config import TwitchApp
    from bot_tv.database import TokenRepository


@dataclass(frozen=True, slots=True)
class VisitHandlers:
    """Qué hacer con lo que pasa en el canal abierto."""

    message: Callable[[twitchio.ChatMessage], Awaitable[None]]
    deleted: Callable[[str], Awaitable[None]]
    # Sin persona, se limpió el chat completo.
    cleared: Callable[[str | None], Awaitable[None]]
    # Empezó un directo, con su número y su hora.
    online: Callable[[str, datetime], Awaitable[None]]
    offline: Callable[[], Awaitable[None]]


class VisitClient(twitchio.Client):
    """Una cuenta de Twitch, y a lo más un canal ajeno a la vez."""

    def __init__(
        self,
        app: TwitchApp,
        credentials: AccountCredentials,
        tokens: TokenRepository,
        account_id: UUID,
        handlers: VisitHandlers,
    ) -> None:
        self.account = credentials.account
        self._credentials = credentials
        self._token_repo = tokens
        self._account_id = account_id
        self._handlers = handlers
        self._channel_id: str | None = None
        self.events = EventWatch(self)
        super().__init__(client_id=app.client_id, client_secret=app.client_secret)

    async def open(self) -> None:
        """Entra con la cuenta. Falla con `SessionExpiredError` si ya no vale."""
        await self.login(load_tokens=False, save_tokens=False)
        try:
            await self.add_token(self._credentials.token, self._credentials.refresh)
        except twitchio.InvalidTokenException:
            # Sin encadenar el original: su mensaje incluye el token.
            raise SessionExpiredError(self.account.role) from None

    @property
    def token(self) -> str | None:
        data = self.tokens.get(self.account.user_id)
        return data["token"] if data else None

    async def listen_to(self, channel_id: str) -> None:
        """Pide el chat de un canal: lo que se escribe y lo que se borra."""
        reader = {"broadcaster_user_id": channel_id, "user_id": self.account.user_id}
        self._channel_id = channel_id
        for payload in (
            eventsub.ChatMessageSubscription(**reader),
            eventsub.ChatMessageDeleteSubscription(**reader),
            eventsub.ChatClearSubscription(**reader),
            eventsub.ChatClearUserMessagesSubscription(**reader),
        ):
            await self.events.subscribe(payload, self.account.user_id)
        live = {"broadcaster_user_id": channel_id}
        # Si Twitch no los da, el directo igual se nota al preguntar cada minuto.
        with contextlib.suppress(twitchio.HTTPException):
            for payload in (
                eventsub.StreamOnlineSubscription(**live),
                eventsub.StreamOfflineSubscription(**live),
            ):
                await self.events.subscribe(payload, self.account.user_id)

    async def event_websocket_welcome(self, payload: twitchio.WebsocketWelcome) -> None:
        self.events.welcome(payload)

    async def event_token_refreshed(
        self, payload: twitchio.TokenRefreshedPayload
    ) -> None:
        """Twitch puede cambiar también el de renovar: la próxima vez hace falta."""
        await self._token_repo.update_tokens(
            self._account_id,
            payload.user_id,
            payload.token,
            payload.refresh_token,
            payload.scopes.selected,
        )

    async def save_tokens(self, path: str | None = None, /) -> None:
        """No escribe .tio.tokens.json: los tokens solo se guardan en la base."""

    def _is_here(self, broadcaster: twitchio.PartialUser) -> bool:
        return broadcaster.id == self._channel_id

    async def event_message(self, payload: twitchio.ChatMessage) -> None:
        # En un chat compartido llegan también los de otros canales.
        if self._is_here(payload.broadcaster) and not payload.source_broadcaster:
            await self._handlers.message(payload)

    async def event_message_delete(self, payload: twitchio.ChatMessageDelete) -> None:
        if self._is_here(payload.broadcaster):
            await self._handlers.deleted(payload.message_id)

    async def event_chat_clear(self, payload: twitchio.ChannelChatClear) -> None:
        if self._is_here(payload.broadcaster):
            await self._handlers.cleared(None)

    async def event_chat_clear_user(
        self, payload: twitchio.ChannelChatClearUserMessages
    ) -> None:
        if self._is_here(payload.broadcaster):
            await self._handlers.cleared(payload.user.id)

    async def event_stream_online(self, payload: twitchio.StreamOnline) -> None:
        if self._is_here(payload.broadcaster):
            await self._handlers.online(payload.id, payload.started_at)

    async def event_stream_offline(self, payload: twitchio.StreamOffline) -> None:
        if self._is_here(payload.broadcaster):
            await self._handlers.offline()

    async def close(self, **options: Any) -> None:
        cancel_reconnections(self)
        await super().close(**options)
