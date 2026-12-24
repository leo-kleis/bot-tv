"""Recuperar la cuenta de quien administra sin correo, desde el propio servidor."""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import TYPE_CHECKING

from bot_tv.accounts.access import RESET_LIFETIME
from bot_tv.accounts.keys import KeyKind, KeyMaker
from bot_tv.accounts.notices import RESET_PATH
from bot_tv.audit import Action, AuditEvent
from bot_tv.audit.events import SERVER

if TYPE_CHECKING:
    from bot_tv.accounts.notices import Notices
    from bot_tv.audit import AuditLog
    from bot_tv.database.repositories.account_repo import AccountRepository

LOGGER = logging.getLogger(__name__)

# Con la extensión que el Bloc de notas agrega sin mostrarla.
_REQUEST_FILES = ("recuperar", "recuperar.txt")
_ANSWER_FILE = "enlace-de-recuperacion.txt"
_CHECK_SECONDS = 5.0


class OwnerRescue:
    """Quien puede crear un archivo en la carpeta protegida ya controla el servidor.

    Al aparecer `recuperar`, deja en la misma carpeta un enlace para crear una
    contraseña nueva. Sirve una vez, por el mismo tiempo que uno enviado por correo.
    """

    def __init__(
        self,
        folder: Path,
        accounts: AccountRepository,
        *,
        keys: KeyMaker,
        audit: AuditLog,
        notices: Notices,
    ) -> None:
        self._folder = folder
        self._accounts = accounts
        self._keys = keys
        self._audit = audit
        self._notices = notices
        self._task: asyncio.Task[None] | None = None

    def start(self) -> None:
        self._task = asyncio.create_task(self._watch())

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            self._task = None

    async def _watch(self) -> None:
        while True:
            try:
                await self.check()
            except Exception as e:
                LOGGER.error(
                    "No se pudo preparar la recuperación: %s", type(e).__name__
                )
            await asyncio.sleep(_CHECK_SECONDS)

    async def check(self) -> None:
        """Atiende el pedido, si hay uno."""
        asked = [self._folder / name for name in _REQUEST_FILES]
        found = [path for path in asked if path.exists()]
        if not found:
            return
        for path in found:
            path.unlink()
        owner = await self._accounts.get_owner()
        if owner is None:
            return
        await self._audit.record(
            AuditEvent(SERVER, Action.RECOVER_PASSWORD, detail={"step": "server_file"})
        )
        key, fingerprint = self._keys.new(KeyKind.RESET_PASSWORD)
        await self._accounts.create_link(
            KeyKind.RESET_PASSWORD,
            fingerprint,
            RESET_LIFETIME,
            account_id=owner.id,
            email=owner.email,
        )
        answer = self._folder / _ANSWER_FILE
        link = self._notices.link(RESET_PATH, key)
        answer.write_text(f"{link}\n", encoding="utf-8")
        LOGGER.warning("El enlace para recuperar la cuenta está en %s", answer)
