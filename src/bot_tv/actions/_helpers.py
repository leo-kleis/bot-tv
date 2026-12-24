"""Helpers compartidos para las acciones del bot."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import twitchio

from bot_tv.audit import Action, Actor, AuditEvent, Outcome

if TYPE_CHECKING:
    from bot_tv.bot import Bot

BOT_NOT_MODERATOR_MSG = (
    "La cuenta Bot no es moderadora de tu canal: agrégala como moderadora en Twitch."
)


def extract_twitch_error_message(exc: twitchio.HTTPException) -> str:
    """Extrae el mensaje legible de una excepción HTTPException de TwitchIO."""
    if isinstance(exc.extra, dict):
        msg = exc.extra.get("message")
        if msg:
            return str(msg)
    elif isinstance(exc.extra, str) and exc.extra:
        return exc.extra
    return str(exc)


def format_role_http_error(
    action_label: str,
    permission_label: str,
    exc: twitchio.HTTPException,
    *,
    conflict_hint: tuple[str, str] | None = None,
) -> str:
    """Mapea un HTTPException de gestión de roles a un mensaje legible."""
    if exc.status in (401, 403):
        return (
            "Error de permisos en Twitch. Asegúrate de tener los tokens "
            f"del Broadcaster autorizados con los permisos de {permission_label}."
        )
    msg_twitch = extract_twitch_error_message(exc)
    if conflict_hint is not None:
        needle, friendly_msg = conflict_hint
        if needle in msg_twitch.lower():
            return friendly_msg
    return f"Error de Twitch al {action_label}: {msg_twitch}"


def get_channel(bot: Bot) -> twitchio.PartialUser:
    """El canal de la cuenta: el único sobre el que se actúa."""
    return twitchio.PartialUser(
        id=bot.broadcaster.user_id,
        name=bot.broadcaster.username,
        http=bot.twitch_http,
    )


async def get_person(bot: Bot, user_id: str) -> dict[str, Any]:
    """Nombre visible y apodo de una persona conocida. Vacío si no se conoce."""
    cache = bot.ready_user_cache
    if cache is not None and (person := cache.get_user(user_id)):
        return person
    info = await bot.user_repo.get_users_info([user_id])
    return dict(info.get(user_id, {}))


async def resolve_display_name(bot: Bot, user_id: str, fallback_username: str) -> str:
    """Obtiene el display_name desde caché lista o DB, con fallback al username."""
    person = await get_person(bot, user_id)
    return person.get("display_name") or fallback_username


async def refuse(
    bot: Bot, actor: Actor, action: Action, target: str, reason: str
) -> None:
    """Deja anotado lo que no llegó a intentarse, y por qué."""
    detail = {"reason": reason}
    await bot.audit.record(AuditEvent(actor, action, Outcome.REFUSED, target, detail))
