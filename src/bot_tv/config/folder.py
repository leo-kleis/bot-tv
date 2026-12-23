"""Carpeta del servidor que solo puede abrir quien lo enciende."""

from __future__ import annotations

import os
from pathlib import Path

# No va en AppData: los programas instalados como paquete ven ahí una copia propia, y
# dos programas de la misma persona leerían archivos distintos.
_DEFAULT_NAME = ".bot-tv"
_OVERRIDE_VARIABLE = "BOT_TV_HOME"
# En Windows, Python lo traduce a permisos: esta cuenta, el sistema y administradores.
_OWNER_ONLY_MODE = 0o700


def protected_folder(*, create: bool = True) -> Path:
    """La carpeta. Si hay que crearla, solo puede abrirla esta cuenta del sistema."""
    override = os.getenv(_OVERRIDE_VARIABLE, "").strip()
    folder = Path(override) if override else Path.home() / _DEFAULT_NAME
    if create and not folder.exists():
        folder.mkdir(parents=True, mode=_OWNER_ONLY_MODE)
    return folder
