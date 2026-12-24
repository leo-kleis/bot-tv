"""Qué correos se aceptan."""

from __future__ import annotations

import re

# Por ahora solo Gmail, con sus propias reglas para el nombre: de 6 a 30 letras,
# números y puntos, sin puntos al principio, al final ni seguidos. Después de un "+" va
# lo que cada persona quiera, y llega al mismo correo.
_MIN_NAME, _MAX_NAME = 6, 30
_ADDRESS = re.compile(
    r"([a-z0-9]+(?:\.[a-z0-9]+)*)(?:\+[a-z0-9._+-]+)?@gmail\.com",
    re.ASCII | re.IGNORECASE,
)
_MAX_LENGTH = 254

INVALID_EMAIL_MSG = (
    "Por ahora solo se aceptan correos de Gmail, como tu.nombre@gmail.com."
)


def is_allowed_email(text: str) -> bool:
    """Que exista de verdad lo dice el enlace que se le envía."""
    match = _ADDRESS.fullmatch(text)
    return (
        match is not None
        and _MIN_NAME <= len(match[1]) <= _MAX_NAME
        and len(text) <= _MAX_LENGTH
    )
