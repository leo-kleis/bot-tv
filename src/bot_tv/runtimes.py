"""Los bots de todas las cuentas: uno por cuenta, sin que lo de una toque a otra."""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncGenerator, Coroutine
from typing import TYPE_CHECKING

from bot_tv.runtime import BotRuntime
from bot_tv.utils.env import BOT_IDLE_SECONDS, IDLE_SHUTDOWN_SECONDS

if TYPE_CHECKING:
    from uuid import UUID

    import asyncpg

    from bot_tv.accounts import AppAccount
    from bot_tv.services import Services


class Runtimes:
    """Crea el bot de cada cuenta y decide cuándo está en marcha.

    Corre mientras alguien de la cuenta tiene la app abierta, y un rato más. El de quien
    administra no descansa si el servidor tampoco se apaga solo; el chat de otro canal,
    sí: solo se lee con alguien mirando.
    """

    def __init__(self, database: asyncpg.Pool, services: Services) -> None:
        self._database = database
        self._services = services
        self._runtimes: dict[UUID, BotRuntime] = {}
        # Los que se quedaron sin nadie y van a detenerse.
        self._resting: dict[UUID, asyncio.Task[None]] = {}
        self._tasks: set[asyncio.Task[None]] = set()

    async def start(self) -> None:
        """Al abrir el servidor: solo el que no espera a que alguien entre."""
        owner = await self._services.accounts.get_owner()
        if owner is not None and _never_rests(owner):
            await self.get(owner.id).start()

    async def stop(self) -> None:
        """Detiene todos a la vez, y espera a que guarden lo que tenían pendiente."""
        resting = [*self._resting.values()]
        for task in resting:
            task.cancel()
        await asyncio.gather(*resting, return_exceptions=True)
        self._resting.clear()
        await asyncio.gather(*(runtime.close() for runtime in self._runtimes.values()))
        # Alguno ya se estaba deteniendo: cortarlo perdería lo que está guardando.
        await asyncio.gather(*self._tasks, return_exceptions=True)

    def get(self, account_id: UUID) -> BotRuntime:
        """El de una cuenta. Tenerlo no lo inicia."""
        runtime = self._runtimes.get(account_id)
        if runtime is None:
            runtime = BotRuntime(
                account_id,
                self._database,
                self._services.settings,
                self._services.audit,
            )
            self._runtimes[account_id] = runtime
        return runtime

    def find(self, account_id: UUID) -> BotRuntime | None:
        """El de una cuenta, si alguien ya lo necesitó."""
        return self._runtimes.get(account_id)

    async def restart_running(self) -> None:
        """Vuelve a iniciar los que están en marcha: cambió algo de todo el servidor."""
        running = [r for r in self._runtimes.values() if r.is_started]
        await asyncio.gather(*(runtime.restart() for runtime in running))

    def someone_is_here(self, account: AppAccount) -> None:
        """Alguien de la cuenta abrió la app."""
        if resting := self._resting.pop(account.id, None):
            resting.cancel()
        self._spawn(self.get(account.id).wake())

    def nobody_is_here(self, account: AppAccount) -> None:
        """Se cerró la última pantalla de la cuenta."""
        if account.id in self._resting:
            return
        if account.id not in self._runtimes:  # se borró, y su pantalla recién cierra
            return
        self._resting[account.id] = asyncio.create_task(self._rest(account))

    async def _rest(self, account: AppAccount) -> None:
        await asyncio.sleep(IDLE_SHUTDOWN_SECONDS or BOT_IDLE_SECONDS)
        # Desde aquí ya no se cancela: quien entre ahora espera a que termine de cerrar.
        del self._resting[account.id]
        runtime = self.get(account.id)
        self._spawn(
            runtime.visited.close() if _never_rests(account) else runtime.stop()
        )

    @contextlib.asynccontextmanager
    async def removing(self, account_id: UUID) -> AsyncGenerator[None]:
        """Detiene el bot de una cuenta mientras se borra, y al salir lo olvida.

        Entretanto nadie puede iniciarlo: lo que guardara quedaría sin dueño.
        """
        await self.get(account_id).close()
        try:
            yield
        finally:
            if resting := self._resting.pop(account_id, None):
                resting.cancel()
            self._runtimes.pop(account_id, None)

    def _spawn(self, work: Coroutine[None, None, None]) -> None:
        task = asyncio.create_task(work)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)


def _never_rests(account: AppAccount) -> bool:
    return account.is_owner and IDLE_SHUTDOWN_SECONDS == 0
