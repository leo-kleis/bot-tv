from __future__ import annotations

import base64
import contextlib
import functools
import hashlib
import re

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

from bot_tv.utils.env import CLIENT_SECRET, ENCRYPTION_KEY

_KEY_LENGTH = 32
_HKDF_SALT = b"bot-tv-token-encryption-hkdf-salt-v1"
_HKDF_INFO = b"bot-tv-oauth-fernet-v1"
_PBKDF2_SALT = b"bot-tv-token-encryption-salt-v1"
_PBKDF2_ITERATIONS = 600_000


# Los errores de TwitchIO incluyen la dirección completa que pidieron, con el secreto de
# la aplicación y los tokens. El registro de uvicorn incluye la clave de acceso y el
# código que entrega Twitch al volver.
_SECRET_PATTERNS = (
    re.compile(
        r"((?:token|refresh_token|access_token|client_secret|code|state)=)[^&\s\"']+",
        re.IGNORECASE,
    ),
    re.compile(r"((?:bearer|oauth)[ :]\s*)[\w.~+/=-]{8,}", re.IGNORECASE),
    re.compile(r"(with token: \")[^\"]+", re.IGNORECASE),
    re.compile(r"(btv1-)[\w=-]{8,}"),
    re.compile(r"(postgres(?:ql)?://)[^@\s\"']+(?=@)", re.IGNORECASE),
)


def redact_secrets(text: str) -> str:
    """Oculta tokens, claves y códigos de un texto que va a los registros."""
    for pattern in _SECRET_PATTERNS:
        text = pattern.sub(r"\1***", text)
    return text


def _derive_hkdf_fernet(secret: str) -> Fernet:
    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=_KEY_LENGTH,
        salt=_HKDF_SALT,
        info=_HKDF_INFO,
    )
    key = base64.urlsafe_b64encode(hkdf.derive(secret.encode()))
    return Fernet(key)


def _derive_legacy_fernets(secret: str) -> list[Fernet]:
    secret_bytes = secret.encode()
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=_KEY_LENGTH,
        salt=_PBKDF2_SALT,
        iterations=_PBKDF2_ITERATIONS,
    )
    pbkdf2_key = base64.urlsafe_b64encode(kdf.derive(secret_bytes))
    sha256_key = base64.urlsafe_b64encode(hashlib.sha256(secret_bytes).digest())
    return [Fernet(pbkdf2_key), Fernet(sha256_key)]


@functools.lru_cache(maxsize=1)
def _legacy_fernet() -> MultiFernet:
    """Claves con que cifraba la app antes de la clave maestra, si siguen en `.env`."""
    fernets: list[Fernet] = []
    if ENCRYPTION_KEY:
        with contextlib.suppress(ValueError):
            fernets.append(Fernet(ENCRYPTION_KEY.encode()))
    if secret := CLIENT_SECRET.strip():
        fernets.append(_derive_hkdf_fernet(secret))
        fernets.extend(_derive_legacy_fernets(secret))
    if not fernets:
        raise InvalidToken
    return MultiFernet(fernets)


def decrypt_legacy(encrypted: str) -> str:
    """Abre un valor cifrado por una versión anterior; `InvalidToken` si no puede."""
    return _legacy_fernet().decrypt(encrypted.encode()).decode()
