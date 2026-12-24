"""Eventos que se le piden a Twitch, y cómo saber si dejó de enviarlos."""

from __future__ import annotations

import asyncio
import logging
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    import twitchio
    from twitchio.eventsub import SubscriptionPayload

LOGGER = logging.getLogger(__name__)

# Cada cuánto se le pregunta a Twitch si sigue enviando los eventos, y cuántas veces
# seguidas tienen que faltar: a la primera, la librería puede estar reconectando.
EVENTS_CHECK_SECONDS = 30.0
_MAX_MISSED_CHECKS = 2


class EventWatch:
    """Lo que escucha un cliente de Twitch.

    Tras algunos cortes, TwitchIO no vuelve a pedir los eventos ni lo avisa. Se le
    pregunta a Twitch porque lo que recuerda la librería puede estar viejo.
    """

    def __init__(self, client: twitchio.Client) -> None:
        self._client = client
        # Eventos que Twitch aceptó enviar, con la cuenta que pidió cada uno.
        self._listening: set[tuple[str, str]] = set()
        # Conexiones que abrió este cliente. Otra copia de la app tiene las suyas.
        self._sessions: set[str] = set()

    async def subscribe(self, payload: SubscriptionPayload, account_id: str) -> None:
        # Sin `as_bot=False`, TwitchIO pide varios eventos con la cuenta del bot.
        await self._client.subscribe_websocket(
            payload, token_for=account_id, as_bot=False
        )
        self._listening.add((payload.type, account_id))

    def welcome(self, payload: twitchio.WebsocketWelcome) -> None:
        self._sessions.add(payload.id)

    async def find_missing(self) -> set[str]:
        """Eventos aceptados que Twitch ya no envía por las conexiones abiertas."""
        active: set[tuple[str, str]] = set()
        for account_id in {account_id for _, account_id in self._listening}:
            answer = await self._client.fetch_eventsub_subscriptions(
                token_for=account_id
            )
            async for item in answer.subscriptions:
                is_mine = item.transport.session_id in self._sessions
                if item.status == "enabled" and is_mine:
                    active.add((item.type, account_id))
        return {kind for kind, _ in self._listening - active}

    def _has_lost_session(self) -> bool:
        accounts = {account_id for _, account_id in self._listening}
        return any(account_id not in self._client.tokens for account_id in accounts)

    async def wait_until_lost(self) -> None:
        """Termina cuando los eventos dejaron de llegar."""
        missed = 0
        while missed < _MAX_MISSED_CHECKS:
            await asyncio.sleep(EVENTS_CHECK_SECONDS)
            if self._has_lost_session():
                LOGGER.warning("Twitch dejó de aceptar la sesión de una cuenta.")
                return
            try:
                missing = await self.find_missing()
            except Exception as e:
                # Sin respuesta no se sabe si faltan: se pregunta en la próxima vuelta.
                LOGGER.debug("No se pudo revisar los eventos: %s", type(e).__name__)
                continue
            missed = missed + 1 if missing else 0
            if missing:
                LOGGER.warning(
                    "Twitch no está enviando: %s", ", ".join(sorted(missing))
                )


def cancel_reconnections(client: twitchio.Client) -> None:
    """TwitchIO no cancela los intentos de reconexión: abrirían otra al terminar."""
    for sockets in client._websockets.values():
        for socket in sockets.values():
            for task in socket._connection_tasks:
                task.cancel()
