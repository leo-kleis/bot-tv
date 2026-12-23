"""Cifrado de Windows (DPAPI): solo abre lo que cifró esta cuenta en este equipo.

https://learn.microsoft.com/windows/win32/api/dpapi/
"""

from __future__ import annotations

import ctypes
import sys
from ctypes import wintypes

_ENTROPY = b"bot-tv/server-config/v1"
# Falla en vez de abrir una ventana: el servidor puede no tener a nadie delante.
_UI_FORBIDDEN = 0x1


class DpapiError(Exception):
    """Windows no pudo cifrar o descifrar."""


class _Blob(ctypes.Structure):
    _fields_ = (("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_char)))


def _to_blob(data: bytes) -> _Blob:
    buffer = ctypes.create_string_buffer(data, len(data))
    return _Blob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_char)))


def _call(function_name: str, data: bytes) -> bytes:
    if sys.platform != "win32":
        raise DpapiError("El cifrado de Windows no existe en este sistema.")
    source, entropy, result = _to_blob(data), _to_blob(_ENTROPY), _Blob()
    function = getattr(ctypes.windll.crypt32, function_name)
    is_done = function(
        ctypes.byref(source),
        None,
        ctypes.byref(entropy),
        None,
        None,
        _UI_FORBIDDEN,
        ctypes.byref(result),
    )
    if not is_done:
        raise DpapiError(f"{function_name} falló (código {ctypes.GetLastError()}).")
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.windll.kernel32.LocalFree(result.data)


def protect(data: bytes) -> bytes:
    """Cifra para esta cuenta de Windows."""
    return _call("CryptProtectData", data)


def unprotect(data: bytes) -> bytes:
    """Descifra lo que cifró esta cuenta de Windows en este equipo."""
    return _call("CryptUnprotectData", data)
