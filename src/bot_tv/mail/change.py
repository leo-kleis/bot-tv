"""Cambiar la cuenta que envía los correos, sin quedarse sin ninguna."""

from __future__ import annotations

import asyncio
from typing import TYPE_CHECKING

from bot_tv.auth.google import revoke
from bot_tv.config import SettingName
from bot_tv.mail.sender import MailError

if TYPE_CHECKING:
    from bot_tv.config import GoogleApp, MailAccount, ServerSettings
    from bot_tv.mail.message import Mail
    from bot_tv.mail.sender import Mailer

NOTHING_WAITING_MSG = "No hay ninguna cuenta nueva por probar."


class MailChange:
    """El cambio en curso. La cuenta de siempre sigue hasta que la nueva envíe.

    Vive en memoria: si el servidor se apaga a la mitad, no cambió nada.
    """

    def __init__(self, settings: ServerSettings, mailer: Mailer) -> None:
        self._settings = settings
        self._mailer = mailer
        self._app: GoogleApp | None = None
        self._waiting: MailAccount | None = None
        # Dos pestañas a la vez: descartar durante la prueba dejaría una cuenta sin
        # permiso como la que envía.
        self._lock = asyncio.Lock()
        # Por qué no salió la última prueba de la cuenta nueva.
        self.error: str | None = None

    @property
    def app(self) -> GoogleApp | None:
        """Proyecto de Google con que se conecta: el recién escrito, o el de siempre."""
        return self._app or self._settings.google_app

    @property
    def waiting_address(self) -> str | None:
        """Cuenta que ya dio permiso y todavía no envía."""
        return self._waiting.address if self._waiting else None

    def begin(self, app: GoogleApp | None) -> None:
        """Se va a ir a Google. Con otras claves, se recuerdan sin guardarlas."""
        self._app = app

    async def take(self, account: MailAccount) -> None:
        """La cuenta nueva dio permiso: falta probarla."""
        async with self._lock:
            previous, self._waiting = self._waiting, account
            self._app = self.error = None
            # Pudo ser la misma, que se conectó otra vez.
            await _revoke_unless_same(previous, account, self._settings.mail_account)

    async def try_out(self, to: str, mail: Mail) -> None:
        """Envía con la nueva y, si sale, pasa a ser la de siempre.

        Si no sale, falla con `MailError` y todo sigue como estaba.
        """
        async with self._lock:
            account = self._waiting
            if account is None:
                raise MailError(NOTHING_WAITING_MSG)
            try:
                await self._mailer.send(to, mail, sender=account)
            except MailError as e:
                self.error = str(e)
                raise
            previous = self._settings.mail_account
            await self._settings.save(
                {
                    SettingName.GOOGLE_CLIENT_ID: account.app.client_id,
                    SettingName.GOOGLE_CLIENT_SECRET: account.app.client_secret,
                    SettingName.MAIL_ADDRESS: account.address,
                    SettingName.MAIL_REFRESH_TOKEN: account.refresh_token,
                }
            )
            self._app = self._waiting = self.error = None
            await _revoke_unless_same(previous, account)

    async def discard(self) -> None:
        """Deja el cambio. A la cuenta nueva se le devuelve su permiso."""
        async with self._lock:
            waiting = self._waiting
            self._app = self._waiting = self.error = None
            await _revoke_unless_same(waiting, self._settings.mail_account)


async def _revoke_unless_same(
    account: MailAccount | None, *kept: MailAccount | None
) -> None:
    """Retira un permiso. Google retira juntos los de una cuenta en un proyecto."""
    if account is None:
        return
    in_use = {(other.address, other.app.client_id) for other in kept if other}
    if (account.address, account.app.client_id) not in in_use:
        await revoke(account)
