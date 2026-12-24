"""Las dos cuentas de Twitch que usa la app."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum

from bot_tv.auth.scopes import BOT_SCOPES, BROADCASTER_SCOPES


class AccountRole(StrEnum):
    """Para qué se usa una cuenta. Hay a lo más una por rol, y se muestran así."""

    BROADCASTER = "broadcaster"
    BOT = "bot"


ROLE_LABELS: dict[AccountRole, str] = {
    AccountRole.BROADCASTER: "Streamer",
    AccountRole.BOT: "Bot",
}

REQUIRED_SCOPES: dict[AccountRole, frozenset[str]] = {
    AccountRole.BOT: BOT_SCOPES,
    AccountRole.BROADCASTER: BROADCASTER_SCOPES,
}


class AccountRoleConflictError(Exception):
    """La cuenta ya se usa para el otro rol."""

    def __init__(self, username: str, role: AccountRole) -> None:
        super().__init__(f"{username} ya está conectada como {ROLE_LABELS[role]}.")
        self.username = username
        self.role = role


class TwitchAccountTakenError(Exception):
    """La cuenta de Twitch, o su canal, ya es de otra cuenta de la app."""


class SessionExpiredError(Exception):
    """Twitch ya no acepta los tokens guardados de una cuenta."""

    def __init__(self, role: AccountRole) -> None:
        super().__init__(f"La sesión de la cuenta {ROLE_LABELS[role]} venció.")
        self.role = role


@dataclass(frozen=True, slots=True)
class Account:
    """Una cuenta conectada, sin sus tokens."""

    role: AccountRole
    user_id: str
    username: str
    scopes: frozenset[str] = frozenset()
    connected_at: datetime | None = None

    @property
    def missing_scopes(self) -> list[str]:
        """Permisos que la app necesita y la cuenta no dio."""
        return sorted(REQUIRED_SCOPES[self.role] - self.scopes)


@dataclass(frozen=True, slots=True)
class AccountCredentials:
    """Una cuenta con sus tokens. Los tokens no aparecen en `repr` ni en los logs."""

    account: Account
    token: str = field(repr=False)
    refresh: str = field(repr=False)
