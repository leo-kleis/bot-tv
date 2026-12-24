"""La clave de Gemini que trae cada cuenta."""

from __future__ import annotations

import logging
import re

import httpx

from bot_tv.utils.network import get_http_client

LOGGER = logging.getLogger(__name__)

# Listar modelos no gasta nada, y Google responde si la clave sirve.
_MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models"
_TIMEOUT_SECONDS = 10.0
# Google no publica su forma, y ya la cambió una vez.
_KEY_FORMAT = re.compile(r"[\x21-\x7e]{20,512}")

BAD_FORMAT_MSG = "Eso no parece una clave de Gemini: va en una línea y sin espacios."
REJECTED_MSG = (
    "Google no reconoce esa clave. Si la acabas de crear, espera un minuto y prueba "
    "otra vez."
)
UNREACHABLE_MSG = "No se pudo consultar a Google. Inténtalo en unos minutos."


class GeminiKeyError(Exception):
    """La clave no sirve, o no se pudo saber. El mensaje es para mostrar."""


async def check_gemini_key(key: str) -> None:
    """Le pregunta a Google si la clave sirve. Falla con `GeminiKeyError`."""
    if not _KEY_FORMAT.fullmatch(key):
        raise GeminiKeyError(BAD_FORMAT_MSG)
    try:
        response = await get_http_client().get(
            _MODELS_URL,
            params={"pageSize": 1},
            # En la dirección quedaría en los registros.
            headers={"x-goog-api-key": key},
            timeout=_TIMEOUT_SECONDS,
        )
    except httpx.HTTPError as e:
        LOGGER.warning("No se pudo comprobar una clave: %s", type(e).__name__)
        raise GeminiKeyError(UNREACHABLE_MSG) from None
    match response.status_code:
        case httpx.codes.OK | httpx.codes.TOO_MANY_REQUESTS:
            return
        case code if code < httpx.codes.INTERNAL_SERVER_ERROR:
            raise GeminiKeyError(REJECTED_MSG)
        case _:
            raise GeminiKeyError(UNREACHABLE_MSG)
