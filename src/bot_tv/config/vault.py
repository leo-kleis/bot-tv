"""Cifrado de lo que se guarda en la base, con claves derivadas de la maestra."""

from __future__ import annotations

import base64
import binascii
import json
import os
from collections.abc import Sequence

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

_KEY_BYTES = 32
_NONCE_BYTES = 12
_VERSION = "v1."


class SealError(Exception):
    """El valor no se puede abrir: otra clave maestra, otro lugar, o lo alteraron."""


class Vault:
    """Cifra y abre valores. Cada propósito tiene su propia clave.

    El contexto (de qué cuenta y qué campo es) no se guarda, pero queda atado al
    valor: copiado a otra fila, no abre.
    """

    def __init__(self, master_key: bytes) -> None:
        if len(master_key) != _KEY_BYTES:
            raise ValueError(f"La clave maestra debe tener {_KEY_BYTES} bytes.")
        self._master_key = master_key
        self._ciphers: dict[str, AESGCM] = {}

    @property
    def master_key(self) -> bytes:
        """Solo para la copia que guarda quien administra."""
        return self._master_key

    def derive_key(self, purpose: str) -> bytes:
        """Clave propia de un propósito. No permite conocer la maestra ni las otras."""
        hkdf = HKDF(
            algorithm=hashes.SHA256(),
            length=_KEY_BYTES,
            salt=None,
            info=f"bot-tv/{purpose}/v1".encode(),
        )
        return hkdf.derive(self._master_key)

    def _cipher(self, purpose: str) -> AESGCM:
        if purpose not in self._ciphers:
            self._ciphers[purpose] = AESGCM(self.derive_key(purpose))
        return self._ciphers[purpose]

    def seal(self, purpose: str, context: Sequence[str], text: str) -> str:
        """Cifra un texto para un propósito y un lugar."""
        nonce = os.urandom(_NONCE_BYTES)
        sealed = self._cipher(purpose).encrypt(nonce, text.encode(), _bind(context))
        return _VERSION + base64.urlsafe_b64encode(nonce + sealed).decode()

    def unseal(self, purpose: str, context: Sequence[str], sealed: str) -> str:
        """Abre un valor de `seal` con el mismo propósito y lugar."""
        if not is_sealed(sealed):
            raise SealError("El valor no tiene el formato esperado.")
        try:
            data = base64.urlsafe_b64decode(sealed.removeprefix(_VERSION))
            nonce, body = data[:_NONCE_BYTES], data[_NONCE_BYTES:]
            return self._cipher(purpose).decrypt(nonce, body, _bind(context)).decode()
        except (InvalidTag, binascii.Error, ValueError) as e:
            raise SealError("El valor no se puede abrir.") from e


def is_sealed(value: str) -> bool:
    """Indica si un valor lo cifró `Vault`, y no una versión anterior de la app."""
    return value.startswith(_VERSION)


def _bind(context: Sequence[str]) -> bytes:
    # En JSON, ("ab", "c") y ("a", "bc") no se confunden.
    return json.dumps(list(context), ensure_ascii=False).encode()


_vault: Vault | None = None


def init_vault(master_key: bytes) -> Vault:
    """Prepara el cifrado al iniciar, con la clave maestra del servidor."""
    global _vault
    _vault = Vault(master_key)
    return _vault


def get_vault() -> Vault:
    """El cifrado del servidor."""
    if _vault is None:
        raise RuntimeError("Falta iniciar el cifrado con init_vault().")
    return _vault
