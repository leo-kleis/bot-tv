"""Borra cada día lo de otros canales que cumplió el plazo de su cuenta."""

from __future__ import annotations

import asyncio
import logging
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from bot_tv.database.repositories.visited_repo import VisitedRepository

LOGGER = logging.getLogger(__name__)

_EVERY_SECONDS = 24 * 60 * 60.0


class VisitedCleanup:
    def __init__(self, repo: VisitedRepository) -> None:
        self._repo = repo
        self._task: asyncio.Task[None] | None = None

    def start(self) -> None:
        """La primera vez, al abrir el servidor: pudo pasar días apagado."""
        self._task = asyncio.create_task(self._purge_forever())

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            self._task = None

    async def _purge_forever(self) -> None:
        while True:
            try:
                await self._repo.purge()
            except Exception as e:
                LOGGER.error("Lo de otros canales sigue ahí: %s", type(e).__name__)
            await asyncio.sleep(_EVERY_SECONDS)
