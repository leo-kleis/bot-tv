"""Código que demuestra que quien instala tiene acceso al servidor."""

from __future__ import annotations

import asyncio
import hmac
import os
import re
import secrets
from pathlib import Path

from bot_tv.config import protected_folder
from bot_tv.utils.env import IS_PRODUCTION

CODE_FILE = "codigo.txt"
_VARIABLE = "INSTALL_CODE"
# Sin las letras y números que se confunden al copiarlos: I, L, O, U, 0 y 1.
_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"
_GROUPS, _GROUP_LENGTH = 3, 4
_WRONG_CODE_SECONDS = 1.0


def asks_code() -> bool:
    """En la red local no se pide, salvo que se haya definido uno."""
    return IS_PRODUCTION or bool(os.getenv(_VARIABLE, "").strip())


class InstallCode:
    """Se deja en la carpeta protegida al abrir la instalación, y sirve una vez.

    Al acertarlo queda atado a ese navegador. Si se pierde, basta con reiniciar el
    servidor: crea otro. En la nube, donde no se ven los archivos, se define como un
    secreto del hosting.
    """

    def __init__(self) -> None:
        self._file: Path | None = None
        self._code = os.getenv(_VARIABLE, "").strip()
        if not self._code:
            self._code = "-".join(_new_group() for _ in range(_GROUPS))
            self._file = protected_folder() / CODE_FILE
            self._file.write_text(self._code + "\n", encoding="utf-8")
        self._key: str | None = None
        # De a uno, y con una pausa al fallar: así no se puede probar de prisa.
        self._lock = asyncio.Lock()

    @property
    def file(self) -> Path | None:
        return self._file

    async def redeem(self, text: str) -> str | None:
        """Clave para el navegador que lo acertó; None si no era o ya se usó."""
        async with self._lock:
            is_right = hmac.compare_digest(_clean(text), _clean(self._code))
            if not is_right or self._key is not None:
                await asyncio.sleep(_WRONG_CODE_SECONDS)
                return None
            self._key = secrets.token_urlsafe()
            self.forget()
            return self._key

    def opens(self, key: str | None) -> bool:
        """Si es el navegador que escribió el código."""
        if self._key is None or not key:
            return False
        return hmac.compare_digest(key.encode(), self._key.encode())

    def forget(self) -> None:
        """Borra el archivo: el código ya no sirve."""
        if self._file:
            self._file.unlink(missing_ok=True)


def _new_group() -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(_GROUP_LENGTH))


def _clean(text: str) -> bytes:
    """Sin guiones ni espacios, y en mayúsculas: se escribe de cualquier forma."""
    return re.sub(r"[\W_]", "", text).upper().encode()
