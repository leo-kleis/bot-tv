"""Envío de correos con la API de Gmail."""

from __future__ import annotations

import asyncio
import base64
import logging
import time
from collections import deque
from email.message import EmailMessage
from email.policy import SMTP
from typing import TYPE_CHECKING, Any

import httpx

from bot_tv.auth.google import GoogleError, GoogleResult, renew
from bot_tv.utils.network import get_http_client

if TYPE_CHECKING:
    from bot_tv.config import MailAccount, ServerSettings
    from bot_tv.mail.message import Mail

LOGGER = logging.getLogger(__name__)

SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
_TIMEOUT_SECONDS = 20.0
# Gmail corta a los 500 al día y bloquea la cuenta por un rato: se para antes.
DAILY_LIMIT = 400
_DAY_SECONDS = 24 * 60 * 60.0
# Se renueva un poco antes de vencer, por lo que demora la petición.
_RENEW_BEFORE_SECONDS = 60.0
_LIMIT_REASONS = frozenset(
    {"dailyLimitExceeded", "rateLimitExceeded", "userRateLimitExceeded"}
)

NOT_CONFIGURED_MSG = "Falta conectar la cuenta que envía los correos."
LIMIT_MSG = "Se alcanzó el máximo de correos por día. Intenta mañana."
DISCONNECTED_MSG = (
    "Google ya no da permiso para enviar con esa cuenta. Conéctala otra vez."
)
WRONG_APP_MSG = "Google no reconoce las claves del proyecto. Cópialas de nuevo."
NOT_ALLOWED_MSG = (
    "Gmail no dejó enviar. Activa la API de Gmail en tu proyecto de Google Cloud y "
    "prueba de nuevo en unos minutos."
)
REJECTED_ADDRESS_MSG = "Gmail no aceptó la dirección de destino."
UNREACHABLE_MSG = "No se pudo conectar con Gmail."
FAILED_MSG = "Gmail no pudo enviar el correo."

_NEEDS_OWNER = frozenset({DISCONNECTED_MSG, WRONG_APP_MSG, NOT_ALLOWED_MSG})

_GOOGLE_MESSAGES = {
    GoogleResult.REVOKED: DISCONNECTED_MSG,
    GoogleResult.WRONG_APP: WRONG_APP_MSG,
    GoogleResult.UNREACHABLE: UNREACHABLE_MSG,
}


class MailError(Exception):
    """El correo no salió. El mensaje es para mostrar."""

    @property
    def needs_owner(self) -> bool:
        """No se arregla solo: quien administra tiene que hacer algo."""
        return str(self) in _NEEDS_OWNER


class Mailer:
    """Envía correos con la cuenta que esté conectada en ese momento."""

    def __init__(self, settings: ServerSettings) -> None:
        self._settings = settings
        self._sent_at: deque[float] = deque()
        # Token para enviar, de qué cuenta es y hasta cuándo sirve.
        self._token: tuple[MailAccount, str, float] | None = None
        self._lock = asyncio.Lock()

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
        self, to: str, mail: Mail, *, sender: MailAccount | None = None
    ) -> None:
        """Envía un correo; falla con `MailError` si no sale.

        `sender` es otra cuenta, que se quiere probar antes de dejarla.
        """
        account = sender or self._settings.mail_account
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
        response = await self._deliver(account, message)
        if response.status_code == httpx.codes.UNAUTHORIZED:
            # Pudo dejar de servir antes de tiempo: se pide otro, una sola vez.
            self._token = None
            response = await self._deliver(account, message)
        if not response.is_success:
            # Sin la respuesta completa: puede traer la dirección de la persona.
            LOGGER.error("Gmail no envió un correo (HTTP %d).", response.status_code)
            raise MailError(_describe(response))

    async def _deliver(
        self, account: MailAccount, message: EmailMessage
    ) -> httpx.Response:
        token = await self._get_token(account)
        raw = base64.urlsafe_b64encode(message.as_bytes(policy=SMTP)).decode()
        try:
            return await get_http_client().post(
                SEND_URL,
                json={"raw": raw},
                headers={"Authorization": f"Bearer {token}"},
                timeout=_TIMEOUT_SECONDS,
            )
        except httpx.HTTPError as e:
            LOGGER.error("No se pudo hablar con Gmail: %s", type(e).__name__)
            raise MailError(UNREACHABLE_MSG) from None

    async def _get_token(self, account: MailAccount) -> str:
        # De a uno: varios correos a la vez piden un solo token.
        async with self._lock:
            if self._token:
                owner, token, until = self._token
                if owner == account and time.monotonic() < until:
                    return token
            try:
                token, seconds = await renew(account)
            except GoogleError as e:
                message = _GOOGLE_MESSAGES.get(e.result, FAILED_MSG)
                raise MailError(message) from None
            until = time.monotonic() + seconds - _RENEW_BEFORE_SECONDS
            self._token = (account, token, until)
            return token


def _describe(response: httpx.Response) -> str:
    match response.status_code:
        case httpx.codes.BAD_REQUEST:
            return REJECTED_ADDRESS_MSG
        case httpx.codes.UNAUTHORIZED:
            return DISCONNECTED_MSG
        case httpx.codes.TOO_MANY_REQUESTS:
            return LIMIT_MSG
        case httpx.codes.FORBIDDEN:
            is_limit = _LIMIT_REASONS & _read_reasons(response)
            return LIMIT_MSG if is_limit else NOT_ALLOWED_MSG
        case _:
            return FAILED_MSG


def _read_reasons(response: httpx.Response) -> set[Any]:
    """Los motivos que da Google, que distinguen un límite de un permiso."""
    try:
        errors = response.json()["error"]["errors"]
        return {error.get("reason") for error in errors}
    except ValueError, KeyError, TypeError, AttributeError:
        return set()
