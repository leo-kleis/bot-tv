"""Envío de correos por Gmail."""

from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
import time
from collections import deque
from email.message import EmailMessage
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from bot_tv.config.server_settings import MailAccount, ServerSettings
    from bot_tv.mail.message import Mail

LOGGER = logging.getLogger(__name__)

SMTP_HOST = "smtp.gmail.com"
SMTP_PORT = 465
_TIMEOUT_SECONDS = 20.0
# Gmail corta a los 500 al día y bloquea la cuenta por un rato: se para antes.
DAILY_LIMIT = 400
_DAY_SECONDS = 24 * 60 * 60.0

NOT_CONFIGURED_MSG = "Falta configurar el correo en Administración."
LIMIT_MSG = "Se alcanzó el máximo de correos por día. Intenta mañana."
REJECTED_LOGIN_MSG = "Gmail rechazó el correo o la contraseña de aplicación."
REJECTED_ADDRESS_MSG = "Gmail no aceptó la dirección de destino."
UNREACHABLE_MSG = "No se pudo conectar con Gmail."
FAILED_MSG = "Gmail no pudo enviar el correo."


class MailError(Exception):
    """El correo no salió. El mensaje es para mostrar."""


class Mailer:
    """Envía correos con la cuenta que esté configurada en ese momento."""

    def __init__(self, settings: ServerSettings) -> None:
        self._settings = settings
        self._sent_at: deque[float] = deque()

    @property
    def is_configured(self) -> bool:
        return self._settings.mail_account is not None

    @property
    def sent_today(self) -> int:
        """Correos de las últimas 24 horas, desde que se encendió el servidor."""
        limit = time.monotonic() - _DAY_SECONDS
        while self._sent_at and self._sent_at[0] <= limit:
            self._sent_at.popleft()
        return len(self._sent_at)

    async def send(
        self, to: str, mail: Mail, account: MailAccount | None = None
    ) -> None:
        """Envía un correo; falla con `MailError` si no sale.

        Con `account` usa esa cuenta, para probarla antes de guardarla.
        """
        account = account or self._settings.mail_account
        if account is None:
            raise MailError(NOT_CONFIGURED_MSG)
        if self.sent_today >= DAILY_LIMIT:
            LOGGER.error("Correo sin enviar: se alcanzó el máximo del día.")
            raise MailError(LIMIT_MSG)
        # Se cuenta antes: varios a la vez no deben pasarse del máximo.
        self._sent_at.append(time.monotonic())
        try:
            message = mail.build(account.address, to)
        except ValueError:
            raise MailError(REJECTED_ADDRESS_MSG) from None
        try:
            # smtplib espera a la red: en otro hilo no detiene al servidor.
            await asyncio.to_thread(_deliver, account, message)
        except (smtplib.SMTPException, OSError, UnicodeError) as e:
            # Sin el error completo: puede traer la dirección de la persona.
            LOGGER.error("No se pudo enviar un correo: %s", type(e).__name__)
            raise MailError(_describe(e)) from None


def _deliver(account: MailAccount, message: EmailMessage) -> None:
    context = ssl.create_default_context()
    with smtplib.SMTP_SSL(
        SMTP_HOST, SMTP_PORT, timeout=_TIMEOUT_SECONDS, context=context
    ) as server:
        server.login(account.address, account.password)
        server.send_message(message)


def _describe(error: Exception) -> str:
    match error:
        # `UnicodeError`: la contraseña trae caracteres que Gmail nunca usa.
        case smtplib.SMTPAuthenticationError() | UnicodeError():
            return REJECTED_LOGIN_MSG
        case smtplib.SMTPRecipientsRefused():
            return REJECTED_ADDRESS_MSG
        case smtplib.SMTPConnectError() | smtplib.SMTPServerDisconnected():
            return UNREACHABLE_MSG
        case smtplib.SMTPException():
            return FAILED_MSG
        case _:
            return UNREACHABLE_MSG
