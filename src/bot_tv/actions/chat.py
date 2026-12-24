"""Mensajes que una cuenta escribe en su canal desde la app."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING

import twitchio

from bot_tv.actions._helpers import get_channel
from bot_tv.audit import Action, Actor, AuditEvent, Outcome

if TYPE_CHECKING:
    from bot_tv.bot import Bot

LOGGER = logging.getLogger(__name__)

UNEXPECTED_MSG = "Error interno del servidor al enviar el mensaje."


async def action_send_message(
    bot: Bot, actor: Actor, sender_id: str, message: str
) -> str | None:
    """Escribe en el canal con la cuenta del streamer o la del bot.

    Retorna por qué no se pudo, o None si se envió. En el registro queda cuánto se
    escribió, no el texto: ese ya está en el historial del chat.
    """
    outcome, error = Outcome.DONE, None
    try:
        await get_channel(bot).send_message(
            message=message, sender=sender_id, token_for=sender_id
        )
    except twitchio.MessageRejectedError as e:
        LOGGER.info("Twitch retuvo un mensaje: %s", e.code)
        outcome, error = Outcome.REFUSED, "Twitch lo retuvo y no lo publicó."
    except twitchio.HTTPException as e:
        LOGGER.error("Fallo al enviar el mensaje de chat en Twitch: %s", e)
        outcome, error = Outcome.REFUSED, f"Error de Twitch (HTTP {e.status})."
    except Exception as e:
        LOGGER.exception("Error inesperado al enviar mensaje de chat: %s", e)
        outcome, error = Outcome.FAILED, UNEXPECTED_MSG
    is_streamer = sender_id == bot.broadcaster.user_id
    bot.audit.enqueue(
        AuditEvent(
            actor,
            Action.SEND_MESSAGE,
            outcome,
            target=bot.broadcaster.username,
            detail={
                "as": "broadcaster" if is_streamer else "bot",
                "characters": len(message),
                **({"reason": error} if error else {}),
            },
        )
    )
    return error
