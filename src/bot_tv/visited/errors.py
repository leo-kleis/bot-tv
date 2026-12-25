"""Por qué no se pudo hacer algo en otro canal. El mensaje es para mostrar."""

from __future__ import annotations

import contextlib
import logging
from collections.abc import AsyncGenerator

import aiohttp
import twitchio

LOGGER = logging.getLogger(__name__)

NO_ACCOUNT_MSG = "Conecta tu cuenta de Twitch en Configuración para abrir otro canal."
SESSION_EXPIRED_MSG = (
    "Twitch cerró la sesión de tu cuenta. Conéctala otra vez en Configuración."
)
UNKNOWN_CHANNEL_MSG = "Ese canal no existe en Twitch."
OWN_CHANNEL_MSG = "Ese es tu canal: está en Mi canal."
CLOSED_CHANNEL_MSG = "Twitch no te deja leer el chat de ese canal."
TOO_MANY_FAVORITES_MSG = "Ya tienes 50 favoritos. Quita uno para agregar otro."
NOT_OPEN_MSG = "Ese canal ya no está abierto. Ábrelo otra vez."
NO_CHATTERS_SCOPE_MSG = (
    "Falta un permiso de Twitch para ver quién está. En Configuración, Twitch, "
    "presiona Volver a conectar."
)
NO_MODERATED_SCOPE_MSG = (
    "Falta un permiso de Twitch para saber dónde moderas. En Configuración, Twitch, "
    "presiona Volver a conectar."
)
NOT_MODERATOR_MSG = "En este canal no eres moderador."
UNREACHABLE_MSG = "No se pudo hablar con Twitch. Intenta de nuevo."
DROPPED_MSG = (
    "Twitch no publicó el mensaje: el canal puede pedir ser seguidor o suscriptor, o "
    "lo retuvo su filtro."
)


class VisitError(Exception):
    """No se hizo. `is_refused` si fue Twitch, o la app, quien no lo permitió."""

    def __init__(self, message: str, *, is_refused: bool = True) -> None:
        super().__init__(message)
        self.is_refused = is_refused


@contextlib.asynccontextmanager
async def twitch_errors() -> AsyncGenerator[None]:
    """Lo que Twitch no permitió, o no contestó, en palabras."""
    try:
        yield
    except twitchio.MessageRejectedError as e:
        LOGGER.info("Twitch retuvo un mensaje: %s", e.code)
        raise VisitError(DROPPED_MSG) from None
    except twitchio.HTTPException as e:
        LOGGER.warning("Twitch rechazó algo en otro canal: %s", e)
        raise VisitError(f"Twitch no lo permitió (HTTP {e.status}).") from None
    # `OSError` incluye un corte por demora.
    except (OSError, aiohttp.ClientError) as e:
        LOGGER.warning("Sin respuesta de Twitch: %s", type(e).__name__)
        raise VisitError(UNREACHABLE_MSG, is_refused=False) from None
