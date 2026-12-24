"""Cuántas operaciones se le piden a la base. El plan gratis de Prisma se detiene en un
máximo al mes, y así se nota antes."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from bot_tv.config import SettingName

if TYPE_CHECKING:
    from bot_tv.config import ServerSettings

LOGGER = logging.getLogger(__name__)

_SAVE_SECONDS = 60 * 60.0
FREE_LIMIT = 200_000


class DatabaseUsage:
    """Cuenta las de este mes. Es lo que pide esta app, no la cifra de Prisma."""

    def __init__(self) -> None:
        self._month = _this_month()
        self._count = 0
        self._task: asyncio.Task[None] | None = None

    def add(self, _query: object = None) -> None:
        self._count += 1

    @property
    def this_month(self) -> int:
        self._turn_page()
        return self._count

    def _turn_page(self) -> None:
        if (month := _this_month()) != self._month:
            self._month, self._count = month, 0

    async def start(self, settings: ServerSettings) -> None:
        """Sigue desde donde quedó, y lo guarda una vez por hora."""
        month, _, count = (settings.database_usage or "").partition(":")
        if month == self._month and count.isdecimal():
            self._count += int(count)
        self._task = asyncio.create_task(self._save_forever(settings))

    async def stop(self, settings: ServerSettings) -> None:
        if self._task:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            self._task = None
            with contextlib.suppress(Exception):
                await self._save(settings)

    async def _save_forever(self, settings: ServerSettings) -> None:
        while True:
            await asyncio.sleep(_SAVE_SECONDS)
            try:
                await self._save(settings)
            except Exception as e:
                LOGGER.error("No se guardó el uso de la base: %s", type(e).__name__)

    async def _save(self, settings: ServerSettings) -> None:
        count = self.this_month
        await settings.save({SettingName.DATABASE_USAGE: f"{self._month}:{count}"})


def _this_month() -> str:
    return datetime.now(UTC).strftime("%Y-%m")


USAGE = DatabaseUsage()
