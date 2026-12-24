"""Claves al azar que la app entrega (sesión, navegador, enlaces) y después reconoce."""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import secrets
from enum import StrEnum

from bot_tv.config import Vault

_SECRET_BYTES = 32
_TAG_BYTES = 16
_CODE_DIGITS = 6


class KeyKind(StrEnum):
    """Para qué sirve una clave: la de un uso no vale para otro."""

    SESSION = "session"
    BROWSER = "browser"
    INVITE = "invite"
    VERIFY_EMAIL = "verify_email"
    CHANGE_EMAIL = "change_email"
    RESET_PASSWORD = "reset_password"  # noqa: S105
    SIGN_IN_CODE = "sign_in_code"


class KeyMaker:
    """Crea claves y las reconoce.

    Cada una lleva una marca que solo este servidor puede calcular: una inventada se
    descarta sin preguntarle a la base, que cobra cada consulta. En la base queda solo
    su huella, que no sirve para entrar.
    """

    def __init__(self, vault: Vault) -> None:
        self._mark_key = vault.derive_key("access-key")
        self._code_key = vault.derive_key("sign-in-code")

    def new(self, kind: KeyKind) -> tuple[str, bytes]:
        """Clave para entregar, y su huella para guardar."""
        secret = secrets.token_bytes(_SECRET_BYTES)
        text = base64.urlsafe_b64encode(secret + self._mark(kind, secret)).decode()
        return text, _fingerprint(kind, secret)

    def read(self, kind: KeyKind, text: str | None) -> bytes | None:
        """Huella de una clave, o None si no la entregó este servidor para ese uso."""
        if not text:
            return None
        try:
            data = base64.b64decode(text, altchars=b"-_", validate=True)
        except binascii.Error, ValueError:
            return None
        secret, mark = data[:_SECRET_BYTES], data[_SECRET_BYTES:]
        if not hmac.compare_digest(mark, self._mark(kind, secret)):
            return None
        return _fingerprint(kind, secret)

    def code_for(self, fingerprint: bytes) -> str:
        """Código corto que va por correo. Se calcula: no hace falta guardarlo."""
        digest = hmac.digest(self._code_key, fingerprint, "sha256")
        return f"{int.from_bytes(digest) % 10**_CODE_DIGITS:0{_CODE_DIGITS}d}"

    def _mark(self, kind: KeyKind, secret: bytes) -> bytes:
        message = kind.encode() + b"\x00" + secret
        return hmac.digest(self._mark_key, message, "sha256")[:_TAG_BYTES]


def _fingerprint(kind: KeyKind, secret: bytes) -> bytes:
    return hashlib.sha256(kind.encode() + b"\x00" + secret).digest()
