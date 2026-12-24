"""De dónde salen la dirección de la base de datos y la clave maestra."""

from __future__ import annotations

import base64
import binascii
import json
import logging
import os
import secrets
import sys
from dataclasses import dataclass, field
from pathlib import Path

from bot_tv.config import dpapi
from bot_tv.config.folder import protected_folder

LOGGER = logging.getLogger(__name__)

_FILE_NAME = "server.json"
_FILE_VERSION = 1
_MASTER_KEY_BYTES = 32
_MASTER_KEY_PREFIX = "btv1-"


class ServerConfigError(Exception):
    """La configuración existe pero no sirve. El mensaje dice qué hacer."""


@dataclass(frozen=True, slots=True)
class ServerConfig:
    """Configuración interna. Sus valores no aparecen en `repr` ni en los registros."""

    database_url: str = field(repr=False)
    master_key: bytes = field(repr=False)


def new_master_key() -> bytes:
    return secrets.token_bytes(_MASTER_KEY_BYTES)


def format_master_key(master_key: bytes) -> str:
    """La clave como texto, para la copia que guarda la persona."""
    return _MASTER_KEY_PREFIX + base64.urlsafe_b64encode(master_key).decode()


def parse_master_key(text: str) -> bytes:
    """Lee una clave escrita con `format_master_key`."""
    try:
        if not text.startswith(_MASTER_KEY_PREFIX):
            raise ValueError
        key = base64.urlsafe_b64decode(text.removeprefix(_MASTER_KEY_PREFIX))
    except binascii.Error, ValueError:
        key = b""
    if len(key) != _MASTER_KEY_BYTES:
        raise ServerConfigError(
            "La clave maestra no es válida: revisa que esté copiada completa."
        )
    return key


def load_server_config() -> ServerConfig | None:
    """La configuración del servidor; None si todavía no está instalado."""
    if sys.platform != "win32" and not has_environment_key():
        raise ServerConfigError(
            "Falta MASTER_KEY. Crea una con: "
            "uv run python extra/server_config.py new-key"
        )
    return _from_environment() or read_server_file() or _from_dotenv()


def has_environment_key() -> bool:
    """La clave la define el hosting, y no el archivo de este equipo."""
    return bool(os.getenv("MASTER_KEY", "").strip())


def _database_url_variable() -> str:
    return (os.getenv("DIRECT_URL") or os.getenv("DATABASE_URL") or "").strip()


def _from_environment() -> ServerConfig | None:
    """En la nube, los dos valores son secretos del hosting."""
    master_key = os.getenv("MASTER_KEY", "").strip()
    if not master_key:
        return None
    database_url = _database_url_variable()
    if not database_url:
        raise ServerConfigError("Con MASTER_KEY también hay que definir DATABASE_URL.")
    return ServerConfig(database_url, parse_master_key(master_key))


def _from_dotenv() -> ServerConfig | None:
    """Primera vez en un equipo que usaba `.env`: toma la base y crea la clave."""
    database_url = _database_url_variable()
    if not database_url:
        return None
    config = ServerConfig(database_url, new_master_key())
    path = save_server_config(config)
    LOGGER.info("La configuración del servidor quedó cifrada en %s.", path.parent)
    return config


def save_server_config(config: ServerConfig) -> Path:
    """Guarda la configuración cifrada para esta cuenta de Windows."""
    content = {
        "version": _FILE_VERSION,
        "database_url": _protect(config.database_url.encode()),
        "master_key": _protect(config.master_key),
    }
    path = protected_folder() / _FILE_NAME
    # Se escribe aparte y se reemplaza: un corte a la mitad no deja el archivo roto.
    partial = path.with_suffix(".partial")
    partial.write_text(json.dumps(content, indent=2), encoding="utf-8")
    partial.replace(path)
    return path


def read_server_file() -> ServerConfig | None:
    """Lo guardado en la carpeta protegida; None si no hay nada."""
    path = protected_folder(create=False) / _FILE_NAME
    if not path.exists():
        return None
    try:
        content = json.loads(path.read_text(encoding="utf-8"))
        return ServerConfig(
            _unprotect(content["database_url"]).decode(),
            _unprotect(content["master_key"]),
        )
    except (dpapi.DpapiError, OSError, ValueError, KeyError, TypeError) as e:
        LOGGER.debug("No se pudo abrir %s: %s", path, type(e).__name__)
        raise ServerConfigError(
            f"No se puede abrir {path}: lo creó otra cuenta de Windows, viene de otro "
            "equipo o está dañado. Con tu copia de la clave maestra puedes instalar de "
            "nuevo sin perder datos."
        ) from None


def _protect(data: bytes) -> str:
    try:
        return base64.b64encode(dpapi.protect(data)).decode()
    except dpapi.DpapiError as e:
        raise ServerConfigError(f"No se pudo cifrar la configuración: {e}") from None


def _unprotect(text: str) -> bytes:
    return dpapi.unprotect(base64.b64decode(text))
