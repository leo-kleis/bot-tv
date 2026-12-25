"""Las fotos de personas y canales que la app no guarda: se recuerdan un rato."""

from __future__ import annotations

import asyncio
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable, Sequence

# Cada foto se pide por separado: se juntan para preguntar una sola vez.
_WAIT_SECONDS = 0.05
_MAX_PER_REQUEST = 100
_MAX_REMEMBERED = 5000
_REMEMBERED_SECONDS = 24 * 60 * 60.0

FetchPictures = Callable[[Sequence[str]], Awaitable[dict[str, str]]]


class PictureFinder:
    """La dirección de la foto de cada persona, preguntando a Twitch de a muchas."""

    def __init__(self, fetch: FetchPictures) -> None:
        self._fetch = fetch
        # None: Twitch no conoce a esa persona, y no hace falta insistir.
        self._known: OrderedDict[str, tuple[float, str | None]] = OrderedDict()
        self._waiting: dict[str, asyncio.Future[str | None]] = {}
        self._tasks: set[asyncio.Task[None]] = set()

    async def find(self, user_id: str) -> str | None:
        known = self._known.get(user_id)
        if known is not None and time.monotonic() - known[0] < _REMEMBERED_SECONDS:
            return known[1]
        waiting = self._waiting.get(user_id)
        if waiting is None:
            waiting = asyncio.get_running_loop().create_future()
            self._waiting[user_id] = waiting
            if len(self._waiting) == 1:
                task = asyncio.create_task(self._ask())
                self._tasks.add(task)
                task.add_done_callback(self._tasks.discard)
        # Quien se va no puede cancelar lo que otros esperan.
        return await asyncio.shield(waiting)

    async def _ask(self) -> None:
        await asyncio.sleep(_WAIT_SECONDS)
        waiting, self._waiting = self._waiting, {}
        user_ids = [*waiting]
        for start in range(0, len(user_ids), _MAX_PER_REQUEST):
            batch = user_ids[start : start + _MAX_PER_REQUEST]
            try:
                found = await self._fetch(batch)
            except Exception:
                # Sin foto queda la inicial. No se recuerda: la próxima vez se pregunta.
                for user_id in batch:
                    waiting[user_id].set_result(None)
                continue
            for user_id in batch:
                self._remember(user_id, found.get(user_id))
                waiting[user_id].set_result(found.get(user_id))

    def _remember(self, user_id: str, url: str | None) -> None:
        self._known[user_id] = (time.monotonic(), url)
        self._known.move_to_end(user_id)
        if len(self._known) > _MAX_REMEMBERED:
            self._known.popitem(last=False)
