"""Por qué no se pudo entrar, registrarse o cambiar una contraseña."""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum


class AccessProblem(StrEnum):
    WRONG_DATA = "wrong_data"
    TOO_MANY = "too_many"
    SUSPENDED = "suspended"
    ONLY_STRONG = "only_strong"
    EMAIL_UNVERIFIED = "email_unverified"
    BAD_LINK = "bad_link"
    WRONG_CODE = "wrong_code"
    NOT_CONFIRMED = "not_confirmed"
    NO_MAIL = "no_mail"
    TWITCH_NOT_LINKED = "twitch_not_linked"
    NO_STRONG_WAY = "no_strong_way"
    LAST_STRONG_WAY = "last_strong_way"
    PASSKEY_FAILED = "passkey_failed"
    PASSKEY_SITE = "passkey_site"
    TOO_MANY_PASSKEYS = "too_many_passkeys"
    SHORT_PASSWORD = "short_password"  # noqa: S105
    LONG_PASSWORD = "long_password"  # noqa: S105
    NO_SYMBOL = "no_symbol"
    BAD_CHARACTER = "bad_character"
    LEAKED_PASSWORD = "leaked_password"  # noqa: S105
    OBVIOUS_PASSWORD = "obvious_password"  # noqa: S105
    UNCHECKED_PASSWORD = "unchecked_password"  # noqa: S105


_MESSAGES = {
    AccessProblem.WRONG_DATA: "El correo, el usuario o la contraseña no coinciden.",
    AccessProblem.TOO_MANY: "Demasiados intentos. Espera un momento.",
    AccessProblem.SUSPENDED: "Esta cuenta está suspendida.",
    AccessProblem.ONLY_STRONG: "Esta cuenta entra solo con Twitch o llave de acceso.",
    AccessProblem.EMAIL_UNVERIFIED: "Confirma tu correo: te enviamos otro enlace.",
    AccessProblem.BAD_LINK: "Este enlace ya se usó o venció.",
    AccessProblem.WRONG_CODE: "El código no coincide.",
    AccessProblem.NOT_CONFIRMED: "Confirma que eres tú para hacer este cambio.",
    AccessProblem.NO_MAIL: "Este servidor todavía no puede enviar correos.",
    AccessProblem.TWITCH_NOT_LINKED: "Esa cuenta de Twitch no está vinculada.",
    AccessProblem.NO_STRONG_WAY: (
        "Primero agrega una llave de acceso o vincula Twitch: si no, no podrías entrar."
    ),
    AccessProblem.LAST_STRONG_WAY: (
        "Es tu única forma de entrar. Agrega otra, o apaga «Entrar solo con Twitch o "
        "llave»."
    ),
    AccessProblem.PASSKEY_FAILED: "No se pudo comprobar la llave de acceso.",
    AccessProblem.PASSKEY_SITE: (
        "Las llaves de acceso no funcionan en esta dirección: usa la dirección pública "
        "de la app o localhost."
    ),
    AccessProblem.TOO_MANY_PASSKEYS: "Llegaste al máximo de llaves: quita una.",
    AccessProblem.SHORT_PASSWORD: "La contraseña necesita al menos 15 caracteres.",
    AccessProblem.LONG_PASSWORD: "La contraseña admite hasta 256 caracteres.",
    AccessProblem.NO_SYMBOL: "La contraseña necesita al menos un signo, como ! ? . -",
    AccessProblem.BAD_CHARACTER: "La contraseña tiene un carácter que no se acepta.",
    AccessProblem.LEAKED_PASSWORD: (
        "Esa contraseña apareció en una filtración de otro sitio. Elige otra."
    ),
    AccessProblem.OBVIOUS_PASSWORD: "La contraseña no puede ser tu correo.",
    AccessProblem.UNCHECKED_PASSWORD: (
        "No se pudo comprobar si la contraseña está filtrada. Intenta de nuevo."
    ),
}


class AccessError(Exception):
    """El mensaje es para mostrar. Nunca dice si una cuenta existe."""

    def __init__(self, problem: AccessProblem, until: datetime | None = None) -> None:
        super().__init__(_MESSAGES[problem])
        self.problem = problem
        # Desde cuándo se puede volver a intentar.
        self.until = until
