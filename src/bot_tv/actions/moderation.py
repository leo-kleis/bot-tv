"""Acciones de moderación de chat ejecutadas vía TwitchIO."""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from http import HTTPStatus
from typing import TYPE_CHECKING

import twitchio

from bot_tv.actions._helpers import BOT_NOT_MODERATOR_MSG, get_channel, refuse
from bot_tv.actions.users import resolve_user
from bot_tv.audit import Action, Actor

if TYPE_CHECKING:
    from bot_tv.audit.events import DetailValue
    from bot_tv.bot import Bot

LOGGER = logging.getLogger(__name__)

_PURGE_SECONDS = 1
_PURGE_REASON = "Purga rápida de mensajes"
_UNEXPECTED_MSG = "Error inesperado al ejecutar la acción de moderación."


@dataclass
class ModerationActionResult:
    """Resultado de una acción de moderación."""

    ok: bool
    target_username: str
    error: str | None = None
    # Twitch no encuentra lo que se quiso moderar.
    is_missing: bool = False


@dataclass
class UserBanStatus:
    """Estado de moderación (ban/timeout) de un usuario en el canal."""

    is_banned: bool = False
    permanent: bool = False
    expires_at: str | None = None
    reason: str | None = None
    created_at: str | None = None
    moderator_id: str | None = None
    moderator_name: str | None = None


async def _run(
    bot: Bot,
    actor: Actor,
    action: Action,
    target_username: str,
    operation: Callable[[], Awaitable[object]],
    detail: Mapping[str, DetailValue],
) -> ModerationActionResult:
    """Modera en Twitch, con su registro. Si no se puede registrar, no se hace."""
    async with bot.audit.action(
        actor, action, target=target_username or None, detail=detail
    ) as step:
        try:
            await operation()
        except twitchio.HTTPException as e:
            LOGGER.error("Twitch rechazó %s a '%s': %s", action, target_username, e)
            lacks_role = e.status == HTTPStatus.FORBIDDEN and bot.separate_bot_id
            error = (
                BOT_NOT_MODERATOR_MSG
                if lacks_role
                else f"Error de Twitch (HTTP {e.status})."
            )
            step.refuse(error)
            return ModerationActionResult(
                False, target_username, error, e.status == HTTPStatus.NOT_FOUND
            )
        except Exception as e:
            LOGGER.exception("Error inesperado en %s a '%s'", action, target_username)
            step.fail(type(e).__name__)
            return ModerationActionResult(False, target_username, _UNEXPECTED_MSG)
    LOGGER.info("Hecho en Twitch: %s a '%s'", action, target_username)
    return ModerationActionResult(True, target_username)


async def _run_on_person(
    bot: Bot,
    actor: Actor,
    action: Action,
    target_username: str,
    operation: Callable[[str], Awaitable[object]],
    detail: Mapping[str, DetailValue] | None = None,
) -> ModerationActionResult:
    """Lo mismo, sobre una persona: `operation` recibe su user_id."""
    res = await resolve_user(bot, target_username)
    user_id = res.user_id
    if not user_id:
        error = res.error or f"No se pudo resolver el ID de '{target_username}'."
        await refuse(bot, actor, action, target_username, error)
        return ModerationActionResult(False, target_username, error)
    return await _run(
        bot,
        actor,
        action,
        target_username,
        lambda: operation(user_id),
        {"user_id": user_id, **(detail or {})},
    )


async def action_ban_user(
    bot: Bot, actor: Actor, target_username: str, reason: str | None = None
) -> ModerationActionResult:
    """Banea permanentemente a un usuario en el canal de Twitch."""
    reason = reason.strip() or None if reason else None

    async def _ban(user_id: str) -> None:
        await get_channel(bot).ban_user(
            moderator=bot.bot_id,
            user=twitchio.PartialUser(id=user_id, http=bot.twitch_http),
            reason=reason,
        )

    return await _run_on_person(
        bot, actor, Action.BAN, target_username, _ban, {"ban_reason": reason}
    )


async def action_unban_user(
    bot: Bot, actor: Actor, target_username: str
) -> ModerationActionResult:
    """Desbanea a un usuario en el canal de Twitch."""

    async def _unban(user_id: str) -> None:
        await get_channel(bot).unban_user(moderator=bot.bot_id, user_id=user_id)

    return await _run_on_person(bot, actor, Action.UNBAN, target_username, _unban)


async def action_get_user_ban_status(bot: Bot, target_username: str) -> UserBanStatus:
    """Consulta en tiempo real a la API de Twitch si un usuario está baneado
    en el canal.
    """
    res = await resolve_user(bot, target_username)
    if not res.user_id:
        return UserBanStatus(is_banned=False)

    canal = get_channel(bot)
    # El broadcaster y el bot no pueden estar baneados en su propio canal
    if res.user_id in (canal.id, bot.bot_id):
        return UserBanStatus(is_banned=False)

    try:
        async for banned_user in canal.fetch_banned_user(
            user_ids=[res.user_id], first=1, max_results=1
        ):
            expires_at_iso = (
                banned_user.expires_at.isoformat() if banned_user.expires_at else None
            )
            created_at_iso = (
                banned_user.created_at.isoformat() if banned_user.created_at else None
            )
            return UserBanStatus(
                is_banned=True,
                permanent=banned_user.expires_at is None,
                expires_at=expires_at_iso,
                reason=banned_user.reason or None,
                created_at=created_at_iso,
                moderator_id=banned_user.moderator.id
                if banned_user.moderator
                else None,
                moderator_name=banned_user.moderator.name
                if banned_user.moderator
                else None,
            )
        return UserBanStatus(is_banned=False)
    except twitchio.HTTPException as e:
        LOGGER.warning(
            "No se pudo consultar el estado de baneo de '%s' (HTTP %s): %s",
            target_username,
            e.status,
            e,
        )
        return UserBanStatus(is_banned=False)
    except Exception as e:
        LOGGER.warning(
            "Error al consultar el estado de baneo de '%s': %s",
            target_username,
            e,
        )
        return UserBanStatus(is_banned=False)


async def action_delete_message(
    bot: Bot, actor: Actor, target_username: str, message_id: str
) -> ModerationActionResult:
    """Elimina un mensaje del chat en Twitch. El historial propio no se toca."""

    async def _delete() -> None:
        await get_channel(bot).delete_chat_messages(
            moderator=bot.bot_id, message_id=message_id
        )

    return await _run(
        bot,
        actor,
        Action.DELETE_MESSAGE,
        target_username,
        _delete,
        {"message_id": message_id},
    )


async def action_clear_chat(bot: Bot, actor: Actor) -> ModerationActionResult:
    """Limpia el chat completo en Twitch. El historial propio no se toca."""

    async def _clear() -> None:
        await get_channel(bot).delete_chat_messages(moderator=bot.bot_id)

    return await _run(
        bot, actor, Action.CLEAR_CHAT, bot.broadcaster.username, _clear, {}
    )


async def action_purge_user(
    bot: Bot, actor: Actor, target_username: str
) -> ModerationActionResult:
    """Borra lo reciente de una persona, con una expulsión de un segundo.

    El historial propio no se toca.
    """

    async def _purge(user_id: str) -> None:
        await get_channel(bot).timeout_user(
            moderator=bot.bot_id,
            user=twitchio.PartialUser(id=user_id, http=bot.twitch_http),
            duration=_PURGE_SECONDS,
            reason=_PURGE_REASON,
        )

    return await _run_on_person(bot, actor, Action.PURGE, target_username, _purge)
