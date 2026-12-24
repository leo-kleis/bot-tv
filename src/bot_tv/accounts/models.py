"""La cuenta de la app, su sesión y quien está al otro lado."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from bot_tv.audit import Actor


class SignInMethod(StrEnum):
    PASSWORD = "password"  # noqa: S105
    TWITCH = "twitch"
    PASSKEY = "passkey"
    LINK = "link"
    INSTALL = "install"


@dataclass(frozen=True, slots=True)
class AppAccount:
    """Cuenta de una persona en la app. No es su cuenta de Twitch."""

    id: UUID
    number: int
    email: str
    name: str
    is_owner: bool
    is_active: bool
    is_email_verified: bool
    only_strong_sign_in: bool
    code_on_new_device: bool
    password_changed_at: datetime | None
    # Cifra su dirección y su dispositivo en la auditoría.
    audit_key: bytes = field(repr=False)


@dataclass(frozen=True, slots=True)
class Visitor:
    """Quien hace la petición, haya entrado o no."""

    address: str
    device: str
    # Huella de la clave que este navegador guarda para que se le reconozca.
    browser: bytes | None = field(default=None, repr=False)

    def as_actor(
        self, account: AppAccount | None = None, session_id: UUID | None = None
    ) -> Actor:
        """Cómo aparece en la auditoría."""
        return Actor(
            account_number=account.number if account else None,
            origin_key=account.audit_key if account else None,
            address=self.address,
            device=self.device,
            session_id=str(session_id) if session_id else None,
        )


@dataclass(frozen=True, slots=True)
class Session:
    """Una entrada abierta en un navegador."""

    id: UUID
    account: AppAccount
    device_id: UUID | None
    method: SignInMethod
    expires_at: datetime
    # Última vez que demostró quién es, para los cambios delicados.
    confirmed_at: datetime | None


# El orden importa: Edge y Opera también dicen Chrome, y Chrome también dice Safari.
_BROWSERS = (
    ("Edge", r"Edg(e|A|iOS)?/"),
    ("Opera", r"OPR/|Opera"),
    ("Samsung Internet", r"SamsungBrowser/"),
    ("Firefox", r"Firefox/|FxiOS/"),
    ("Chrome", r"Chrome/|CriOS/"),
    ("Safari", r"Safari/"),
)
_SYSTEMS = (
    ("iPhone", r"iPhone"),
    ("iPad", r"iPad"),
    ("Android", r"Android"),
    ("Windows", r"Windows"),
    ("Mac", r"Macintosh|Mac OS X"),
    ("ChromeOS", r"CrOS"),
    ("Linux", r"Linux"),
)
UNKNOWN_DEVICE = "Navegador desconocido"


def describe_device(user_agent: str) -> str:
    """Nombre para mostrar: "Chrome en Windows"."""
    browser = _first_match(_BROWSERS, user_agent)
    system = _first_match(_SYSTEMS, user_agent)
    if browser and system:
        return f"{browser} en {system}"
    return browser or system or UNKNOWN_DEVICE


def _first_match(names: tuple[tuple[str, str], ...], text: str) -> str | None:
    return next((name for name, pattern in names if re.search(pattern, text)), None)
