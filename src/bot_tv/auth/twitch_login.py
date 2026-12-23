"""Inicio de sesión con Twitch: ida, retorno y desconexión.

Es el flujo de código de autorización de Twitch:
https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/

El intento en curso viaja en una cookie cifrada y no en memoria: en la nube el servidor
se apaga cuando nadie lo usa, y puede reiniciarse mientras la persona está en Twitch.
"""

from __future__ import annotations

import hmac
import json
import logging
import secrets
import time
from dataclasses import asdict, dataclass
from enum import StrEnum
from typing import Any
from urllib.parse import urlencode

import httpx

from bot_tv.auth.accounts import REQUIRED_SCOPES, Account, AccountRole
from bot_tv.config import SealError, TwitchApp, get_vault
from bot_tv.utils.network import get_http_client

LOGGER = logging.getLogger(__name__)

AUTHORIZE_URL = "https://id.twitch.tv/oauth2/authorize"
EXCHANGE_URL = "https://id.twitch.tv/oauth2/token"
VALIDATE_URL = "https://id.twitch.tv/oauth2/validate"
REVOKE_URL = "https://id.twitch.tv/oauth2/revoke"
USERS_URL = "https://api.twitch.tv/helix/users"

ATTEMPT_LIFETIME_SECONDS = 600
_ATTEMPT_PURPOSE = "login-attempt"
_STATE_BYTES = 32


class LoginResult(StrEnum):
    """Cómo terminó un intento. La interfaz tiene el texto de cada uno."""

    CONNECTED = "connected"
    CANCELLED = "cancelled"
    EXPIRED = "expired"
    INVALID = "invalid"
    MISSING_SCOPES = "missing_scopes"
    SAME_ACCOUNT = "same_account"
    FAILED = "failed"


class LoginError(Exception):
    """El intento no terminó en una cuenta conectada."""

    def __init__(self, result: LoginResult) -> None:
        super().__init__(result)
        self.result = result


@dataclass(frozen=True, slots=True)
class LoginAttempt:
    """Un inicio de sesión en curso, atado a un rol y al navegador que lo pidió."""

    role: AccountRole
    redirect_uri: str
    state: str

    @classmethod
    def create(cls, role: AccountRole, redirect_uri: str) -> LoginAttempt:
        return cls(role, redirect_uri, secrets.token_urlsafe(_STATE_BYTES))

    def authorize_url(self, app: TwitchApp) -> str:
        """Página de Twitch a la que va la persona."""
        query = {
            "client_id": app.client_id,
            "redirect_uri": self.redirect_uri,
            "response_type": "code",
            "scope": " ".join(sorted(REQUIRED_SCOPES[self.role])),
            "state": self.state,
            # Muestra siempre con qué cuenta se entra: son dos, y el navegador suele
            # tener abierta la otra.
            "force_verify": "true",
        }
        return f"{AUTHORIZE_URL}?{urlencode(query)}"

    def seal(self) -> str:
        """Valor cifrado para la cookie."""
        content = {**asdict(self), "created_at": time.time()}
        return get_vault().seal(_ATTEMPT_PURPOSE, (), json.dumps(content))

    @classmethod
    def open(cls, sealed: str) -> LoginAttempt:
        """Lee la cookie. Falla si no está, venció o no la escribió esta app."""
        try:
            data = json.loads(get_vault().unseal(_ATTEMPT_PURPOSE, (), sealed))
            if time.time() - data["created_at"] > ATTEMPT_LIFETIME_SECONDS:
                raise LoginError(LoginResult.EXPIRED)
            return cls(AccountRole(data["role"]), data["redirect_uri"], data["state"])
        except SealError, ValueError, KeyError, TypeError:
            raise LoginError(LoginResult.EXPIRED) from None

    def check_state(self, state: str) -> None:
        """El retorno tiene que ser el de este intento, no uno armado por otro sitio."""
        if not hmac.compare_digest(state.encode(), self.state.encode()):
            raise LoginError(LoginResult.INVALID)


@dataclass(frozen=True, slots=True)
class LoginTokens:
    """Lo que Twitch entrega al volver."""

    account: Account
    token: str
    refresh: str
    display_name: str
    # Sin foto si Twitch no la entregó: no impide conectar la cuenta.
    profile_image_url: str | None


async def _request(
    method: str, url: str, *, action: str, **options: Any
) -> dict[str, Any]:
    """Pide algo a Twitch. Los registros solo dicen qué falló, nunca qué se envió."""
    try:
        response = await get_http_client().request(method, url, **options)
        response.raise_for_status()
        data = response.json() if response.content else {}
    except httpx.HTTPStatusError as e:
        LOGGER.error("Twitch rechazó %s (HTTP %d).", action, e.response.status_code)
        raise LoginError(LoginResult.FAILED) from None
    except (httpx.HTTPError, ValueError) as e:
        LOGGER.error("No se pudo completar %s: %s", action, type(e).__name__)
        raise LoginError(LoginResult.FAILED) from None
    if not isinstance(data, dict):
        raise LoginError(LoginResult.FAILED)
    return data


async def finish_login(app: TwitchApp, attempt: LoginAttempt, code: str) -> LoginTokens:
    """Cambia el código por los tokens y averigua de qué cuenta son."""
    issued = await _request(
        "POST",
        EXCHANGE_URL,
        action="el código de inicio de sesión",
        data={
            "client_id": app.client_id,
            "client_secret": app.client_secret,
            "code": code,
            "grant_type": "authorization_code",
            "redirect_uri": attempt.redirect_uri,
        },
    )
    token, refresh = issued.get("access_token"), issued.get("refresh_token")
    if not isinstance(token, str) or not isinstance(refresh, str):
        raise LoginError(LoginResult.FAILED)

    identity = await _request(
        "GET",
        VALIDATE_URL,
        action="la validación de la cuenta",
        headers={"Authorization": f"OAuth {token}"},
    )
    if identity.get("client_id") != app.client_id or not identity.get("user_id"):
        raise LoginError(LoginResult.FAILED)
    account = Account(
        role=attempt.role,
        user_id=str(identity["user_id"]),
        username=str(identity.get("login") or identity["user_id"]),
        scopes=frozenset(identity.get("scopes") or ()),
    )
    if account.missing_scopes:
        await revoke(app, token)
        raise LoginError(LoginResult.MISSING_SCOPES)
    profile = await _fetch_profile(app, token)
    return LoginTokens(
        account,
        token,
        refresh,
        display_name=str(profile.get("display_name") or account.username),
        profile_image_url=profile.get("profile_image_url") or None,
    )


async def _fetch_profile(app: TwitchApp, token: str) -> dict[str, Any]:
    """Nombre y foto de la cuenta que acaba de entrar; vacío si no se pudo."""
    try:
        answer = await _request(
            "GET",
            USERS_URL,
            action="el perfil de la cuenta",
            headers={"Authorization": f"Bearer {token}", "Client-Id": app.client_id},
        )
    except LoginError:
        return {}
    users = answer.get("data")
    return users[0] if isinstance(users, list) and users else {}


async def revoke(app: TwitchApp, token: str) -> None:
    """Retira el permiso en Twitch. Si ya no valía, no hay nada que retirar."""
    try:
        await _request(
            "POST",
            REVOKE_URL,
            action="el retiro del permiso",
            data={"client_id": app.client_id, "token": token},
        )
    except LoginError:
        LOGGER.warning("El permiso anterior puede seguir en tus conexiones de Twitch.")
