"""Permiso de Google para enviar correos: ida, retorno, renovación y retiro.

Es el flujo de Google para aplicaciones web:
https://developers.google.com/identity/protocols/oauth2/web-server

Solo se pide enviar. Con este permiso, la app no puede leer ningún correo.
"""

from __future__ import annotations

import base64
import json
import logging
from dataclasses import asdict, dataclass, field
from enum import StrEnum
from typing import Any
from urllib.parse import urlencode

import httpx

from bot_tv.auth.attempts import (
    AttemptExpiredError,
    is_same_state,
    new_state,
    open_attempt,
    seal_attempt,
)
from bot_tv.config import GoogleApp, MailAccount
from bot_tv.utils.network import get_http_client

LOGGER = logging.getLogger(__name__)

AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"  # noqa: S105
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send"
# Los dos primeros solo dicen qué cuenta es, para mostrarla.
_SCOPES = ("openid", "email", SEND_SCOPE)
_ISSUERS = frozenset({"https://accounts.google.com", "accounts.google.com"})
_ATTEMPT_PURPOSE = "google-attempt"
_DEFAULT_TOKEN_SECONDS = 3600.0


class GoogleResult(StrEnum):
    """Cómo terminó. La interfaz tiene el texto de cada uno."""

    CONNECTED = "connected"
    CANCELLED = "cancelled"
    EXPIRED = "expired"
    INVALID = "invalid"
    MISSING_SCOPES = "missing_scopes"
    WRONG_APP = "wrong_app"
    # Se retiró el permiso, o cambió la contraseña de la cuenta de Google.
    REVOKED = "revoked"
    UNREACHABLE = "unreachable"
    # Dio permiso, pero la prueba no salió.
    NOT_SENDING = "not_sending"
    FAILED = "failed"


class GoogleError(Exception):
    """Google no dio, o ya no da, el permiso."""

    def __init__(self, result: GoogleResult) -> None:
        super().__init__(result)
        self.result = result


@dataclass(frozen=True, slots=True)
class GoogleAttempt:
    """Una ida a Google en curso."""

    redirect_uri: str
    session_id: str
    # Con las claves de qué proyecto se fue, y a qué pantalla se vuelve.
    client_id: str
    return_to: str
    state: str = field(default_factory=new_state)

    def authorize_url(self, app: GoogleApp) -> str:
        """Página de Google a la que va la persona."""
        query = {
            "client_id": app.client_id,
            "redirect_uri": self.redirect_uri,
            "response_type": "code",
            "scope": " ".join(_SCOPES),
            "state": self.state,
            # Para seguir enviando sin volver a preguntar. Google solo entrega ese
            # permiso cuando la persona lo acepta, así que se le pide siempre.
            "access_type": "offline",
            "prompt": "select_account consent",
        }
        return f"{AUTHORIZE_URL}?{urlencode(query)}"

    def seal(self) -> str:
        return seal_attempt(_ATTEMPT_PURPOSE, asdict(self))

    @classmethod
    def open(cls, sealed: str) -> GoogleAttempt:
        try:
            return cls(**open_attempt(_ATTEMPT_PURPOSE, sealed))
        except AttemptExpiredError, TypeError:
            raise GoogleError(GoogleResult.EXPIRED) from None

    def check_state(self, state: str) -> None:
        if not is_same_state(state, self.state):
            raise GoogleError(GoogleResult.INVALID)


async def finish_connection(
    app: GoogleApp, attempt: GoogleAttempt, code: str
) -> MailAccount:
    """La cuenta que aceptó, con su permiso para enviar."""
    issued = await _ask_token(
        app,
        grant_type="authorization_code",
        code=code,
        redirect_uri=attempt.redirect_uri,
    )
    # En la página de Google se puede desmarcar cada permiso.
    if SEND_SCOPE not in str(issued.get("scope", "")).split():
        raise GoogleError(GoogleResult.MISSING_SCOPES)
    refresh = issued.get("refresh_token")
    address = _read_address(issued.get("id_token"), app)
    if not isinstance(refresh, str) or address is None:
        raise GoogleError(GoogleResult.FAILED)
    return MailAccount(address, refresh, app)


async def renew(account: MailAccount) -> tuple[str, float]:
    """Un token nuevo para enviar, y cuántos segundos dura."""
    issued = await _ask_token(
        account.app, grant_type="refresh_token", refresh_token=account.refresh_token
    )
    token, seconds = issued.get("access_token"), issued.get("expires_in")
    if not isinstance(token, str):
        raise GoogleError(GoogleResult.FAILED)
    is_number = isinstance(seconds, (int, float))
    return token, float(seconds) if is_number else _DEFAULT_TOKEN_SECONDS


async def revoke(account: MailAccount) -> None:
    """Retira el permiso en Google. Si ya no valía, no hay nada que retirar."""
    try:
        response = await get_http_client().post(
            REVOKE_URL, data={"token": account.refresh_token}
        )
        response.raise_for_status()
    except httpx.HTTPError as e:
        LOGGER.warning("No se pudo retirar el permiso anterior: %s", type(e).__name__)


async def _ask_token(app: GoogleApp, **fields: str) -> dict[str, Any]:
    """Pide un token. Los registros solo dicen qué falló, nunca qué se envió."""
    secrets = {"client_id": app.client_id, "client_secret": app.client_secret}
    try:
        response = await get_http_client().post(TOKEN_URL, data={**secrets, **fields})
        answer = response.json()
    except (httpx.HTTPError, ValueError) as e:
        LOGGER.error("No se pudo hablar con Google: %s", type(e).__name__)
        raise GoogleError(GoogleResult.UNREACHABLE) from None
    if not isinstance(answer, dict):
        raise GoogleError(GoogleResult.FAILED)
    if response.is_success:
        return answer
    match answer.get("error"):
        case "invalid_client" | "unauthorized_client":
            result = GoogleResult.WRONG_APP
        case "invalid_grant" if "refresh_token" in fields:
            result = GoogleResult.REVOKED
        case _:
            result = GoogleResult.FAILED
    LOGGER.error("Google no dio permiso: %s (%d).", result, response.status_code)
    raise GoogleError(result)


def _read_address(id_token: object, app: GoogleApp) -> str | None:
    """Correo de la cuenta. No se comprueba la firma: llegó directo de Google."""
    try:
        content = str(id_token).split(".")[1]
        padding = "=" * (-len(content) % 4)
        claims = json.loads(base64.urlsafe_b64decode(content + padding))
        is_ours = claims["aud"] == app.client_id and claims["iss"] in _ISSUERS
        # Su documentación lo muestra como texto y como valor lógico.
        is_verified = str(claims["email_verified"]).lower() == "true"
        address = claims["email"]
    except IndexError, ValueError, KeyError, TypeError:
        return None
    if not is_ours or not is_verified or not isinstance(address, str):
        return None
    return address.lower()
