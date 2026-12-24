"""Guarda por grupos lo que se escribe en el canal abierto."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import AsyncGenerator
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from uuid import UUID

    from bot_tv.database.repositories.visited_repo import (
        VisitedMessage,
        VisitedRepository,
    )
    from bot_tv.events import Visit

LOGGER = logging.getLogger(__name__)

_FLUSH_SECONDS = 10.0
_MAX_BATCH = 200
# Si la base no responde, lo más antiguo se pierde: no puede crecer sin fin.
_MAX_PENDING = 5000


class VisitHistory:
    """Lo escrito en un canal desde que se abrió, camino a la base."""

    def __init__(self, repo: VisitedRepository, account_id: UUID, visit: Visit) -> None:
        self._repo = repo
        self._account_id = account_id
        self._visit = visit
        self._pending: dict[UUID, VisitedMessage] = {}
        # Escribir y borrar, de a uno: si no, lo borrado podría entrar después.
        self._lock = asyncio.Lock()
        self._task = asyncio.create_task(self._flush_forever())
        # Se juntaron muchos antes de tiempo.
        self._early_flush: asyncio.Task[None] | None = None

    def add(self, message: VisitedMessage) -> None:
        """Sin esperar nada: si se borra enseguida, ya tiene que estar aquí."""
        self._pending[message.id] = message
        while len(self._pending) > _MAX_PENDING:
            del self._pending[next(iter(self._pending))]
        is_flushing = self._early_flush is not None and not self._early_flush.done()
        if len(self._pending) >= _MAX_BATCH and not is_flushing:
            self._early_flush = asyncio.create_task(self.flush())

    async def delete(self, message_id: UUID) -> None:
        """Se borró en Twitch: aquí tampoco queda."""
        async with self._lock:
            self._pending.pop(message_id, None)
            await self._repo.delete_message(self._account_id, message_id)

    async def clear(self, user_id: str | None) -> None:
        """Lo de una persona en este canal, o todo."""
        async with self._lock:
            self.drop(user_id)
            await self._repo.delete_from_channel(
                self._account_id, self._visit.channel_id, user_id
            )

    def drop(self, user_id: str | None) -> None:
        """Olvida lo de una persona, o todo, que todavía no se guarda."""
        self._pending = {
            message_id: message
            for message_id, message in self._pending.items()
            if user_id is not None and message.user_id != user_id
        }

    @contextlib.asynccontextmanager
    async def paused(self) -> AsyncGenerator[None]:
        """Nada se escribe entretanto: lo que se borre no puede volver a entrar."""
        async with self._lock:
            yield

    async def flush(self) -> None:
        async with self._lock:
            batch = list(self._pending.values())
            if not batch:
                return
            try:
                await self._repo.save_messages(self._account_id, self._visit, batch)
            except Exception as e:
                LOGGER.error(
                    "Chat de otro canal sin guardar por ahora: %s", type(e).__name__
                )
                return
            for message in batch:
                self._pending.pop(message.id, None)

    async def close(self) -> None:
        """Guarda lo que falte."""
        self._task.cancel()
        await asyncio.gather(self._task, return_exceptions=True)
        await self.flush()

    async def _flush_forever(self) -> None:
        while True:
            await asyncio.sleep(_FLUSH_SECONDS)
            # Protegido: cortado entre la base y la lista, se guardaría dos veces.
            await asyncio.shield(self.flush())
