"""Contraseñas: qué se acepta y cómo se guardan."""

from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import secrets
import unicodedata

import httpx
from cryptography.exceptions import InvalidKey
from cryptography.hazmat.primitives.kdf.argon2 import Argon2id

from bot_tv.accounts.errors import AccessError, AccessProblem
from bot_tv.config import Vault
from bot_tv.utils.network import get_http_client

LOGGER = logging.getLogger(__name__)

# NIST SP 800-63B-4: 15 cuando la contraseña va sola.
MIN_LENGTH = 15
MAX_LENGTH = 256
# Categorías de Unicode: puntuación y símbolos.
_SYMBOLS = frozenset("PS")
# El doble de trabajo que el mínimo de OWASP: m=47104 (46 MiB), t=1, p=1.
_MEMORY_KIB = 47104
_ITERATIONS = 2
# Con más de uno, cryptography 50 puede bloquearse al usarse desde varios hilos.
_LANES = 1
_SALT_BYTES = 16
_HASH_BYTES = 32
# Cada cálculo ocupa 46 MiB: dos a la vez, y el resto espera.
_MAX_AT_ONCE = 2

_LEAKS_URL = "https://api.pwnedpasswords.com/range/"
_LEAKS_PREFIX = 5
_LEAKS_TIMEOUT_SECONDS = 8.0


class Passwords:
    """Comprueba y guarda contraseñas.

    Al cálculo se le suma una clave derivada de la maestra: con una copia de la base,
    pero sin el servidor, no se pueden probar contraseñas.
    """

    def __init__(self, vault: Vault) -> None:
        self._pepper = vault.derive_key("password")
        self._slots = asyncio.Semaphore(_MAX_AT_ONCE)
        # Para tardar lo mismo cuando la cuenta no existe.
        self._nobody = self._derive(secrets.token_urlsafe())

    async def check(self, password: str, email: str) -> None:
        """Falla con `AccessError` si la contraseña no sirve."""
        password = _normalize(password)
        if len(password) < MIN_LENGTH:
            raise AccessError(AccessProblem.SHORT_PASSWORD)
        if len(password) > MAX_LENGTH:
            raise AccessError(AccessProblem.LONG_PASSWORD)
        if not password.isprintable():
            raise AccessError(AccessProblem.BAD_CHARACTER)
        if not any(unicodedata.category(char)[0] in _SYMBOLS for char in password):
            raise AccessError(AccessProblem.NO_SYMBOL)
        if password.casefold() == email.casefold():
            raise AccessError(AccessProblem.OBVIOUS_PASSWORD)
        if await _is_leaked(password):
            raise AccessError(AccessProblem.LEAKED_PASSWORD)

    async def hash(self, password: str) -> str:
        async with self._slots:
            return await asyncio.to_thread(self._derive, _normalize(password))

    async def verify(self, password: str, stored: str | None) -> bool:
        """Compara con la guardada. Sin ninguna, tarda lo mismo y responde que no."""
        password = _normalize(password)[:MAX_LENGTH]
        async with self._slots:
            matches = await asyncio.to_thread(
                self._matches, password, stored or self._nobody
            )
        return matches and stored is not None

    def _derive(self, password: str) -> str:
        argon = Argon2id(
            salt=os.urandom(_SALT_BYTES),
            length=_HASH_BYTES,
            iterations=_ITERATIONS,
            lanes=_LANES,
            memory_cost=_MEMORY_KIB,
            secret=self._pepper,
        )
        return argon.derive_phc_encoded(password.encode())

    def _matches(self, password: str, stored: str) -> bool:
        try:
            Argon2id.verify_phc_encoded(password.encode(), stored, secret=self._pepper)
        except InvalidKey:
            return False
        return True


def _normalize(password: str) -> str:
    """La misma contraseña, en otro equipo, puede traer otros bytes (ñ, tildes)."""
    return unicodedata.normalize("NFC", password.encode(errors="replace").decode())


async def _is_leaked(password: str) -> bool:
    """Pregunta a Have I Been Pwned con 5 de los 40 caracteres de su huella."""
    digest = hashlib.sha1(password.encode(), usedforsecurity=False).hexdigest().upper()
    prefix, rest = digest[:_LEAKS_PREFIX], digest[_LEAKS_PREFIX:]
    try:
        response = await get_http_client().get(
            _LEAKS_URL + prefix,
            # Agrega filas falsas, con 0 apariciones, para que el tamaño no diga nada.
            headers={"Add-Padding": "true"},
            timeout=_LEAKS_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
    except httpx.HTTPError as e:
        LOGGER.error("No se pudo comprobar una contraseña: %s", type(e).__name__)
        raise AccessError(AccessProblem.UNCHECKED_PASSWORD) from None
    for line in response.text.splitlines():
        suffix, _, count = line.partition(":")
        if suffix == rest:
            return count.strip() != "0"
    return False
