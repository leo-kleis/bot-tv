"""Acciones de gestión de usuarios y roles del bot."""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING

import twitchio

from bot_tv.actions._helpers import (
    extract_twitch_error_message,
    format_role_http_error,
    get_channel,
    get_person,
    refuse,
    resolve_display_name,
)
from bot_tv.actions.models import (
    NicknameResult,
    UserResolveResult,
    UserRolesResult,
)
from bot_tv.audit import Action, Actor, AuditEvent, Outcome
from bot_tv.events import (
    UserNicknameUpdatedEvent,
    UserRoleUpdatedEvent,
)

if TYPE_CHECKING:
    from bot_tv.bot import Bot

LOGGER = logging.getLogger(__name__)

BROADCASTER_ROLES_MSG = "No se pueden modificar los roles del broadcaster."


async def _sync_irc_user(
    bot: Bot,
    user_id: str,
    username: str,
    *,
    nickname: str | None = None,
    update_nickname: bool = False,
    role: str | None = None,
    update_role: bool = False,
    is_bot: bool | None = None,
    is_moderator: bool | None = None,
    is_vip: bool | None = None,
    is_subscriber: bool | None = None,
    sub_tier: str | None = None,
    update_sub_tier: bool = False,
) -> None:
    """Delega al cliente IRC la actualización de estado de un usuario conectado."""
    if not bot.irc:
        return
    await bot.irc.sync_user_state(
        user_id,
        username,
        nickname=nickname,
        update_nickname=update_nickname,
        role=role,
        update_role=update_role,
        is_bot=is_bot,
        is_moderator=is_moderator,
        is_vip=is_vip,
        is_subscriber=is_subscriber,
        sub_tier=sub_tier,
        update_sub_tier=update_sub_tier,
    )


async def resolve_user(bot: Bot, username: str) -> UserResolveResult:
    """Busca entre las personas conocidas; si no está, le pregunta a Twitch."""
    cache = bot.ready_user_cache
    user_id = await bot.user_repo.get_user_id_by_name(username.lower(), cache=cache)
    if user_id:
        return UserResolveResult(
            user_id=user_id, found_locally=True, found_on_twitch=False
        )

    try:
        twitch_user = await bot.fetch_user(login=username)
        if not twitch_user:
            return UserResolveResult(
                user_id=None,
                found_locally=False,
                found_on_twitch=False,
                error=f"Usuario '{username}' no encontrado en Twitch.",
            )

        user_id = twitch_user.id
        await bot.user_repo.upsert_user(
            user_id,
            twitch_user.name or username,
            twitch_user.display_name,
            cache=bot.ready_user_cache,
        )
        return UserResolveResult(
            user_id=user_id, found_locally=False, found_on_twitch=True
        )
    except Exception as e:
        LOGGER.exception("Error al buscar usuario en Twitch.")
        return UserResolveResult(
            user_id=None,
            found_locally=False,
            found_on_twitch=False,
            error=str(e),
        )


async def action_set_nickname(
    bot: Bot, actor: Actor, username: str, nickname: str | None
) -> NicknameResult | None:
    """Asigna o elimina el apodo de una persona. None si la cuenta no la conoce."""
    cache = bot.ready_user_cache
    user_id = await bot.user_repo.get_user_id_by_name(username.lower(), cache=cache)
    if not user_id:
        return None

    before = (await get_person(bot, user_id)).get("nickname")
    async with bot.audit.action(
        actor,
        Action.CHANGE_NICKNAME,
        target=username,
        detail={"user_id": user_id, "before": before, "after": nickname},
    ):
        await bot.user_repo.set_nickname(user_id, nickname, cache=bot.ready_user_cache)

    await _sync_irc_user(
        bot, user_id, username, nickname=nickname, update_nickname=True
    )

    display_name = await resolve_display_name(bot, user_id, username)

    await bot.event_bus.emit(
        UserNicknameUpdatedEvent(
            user_id=user_id,
            username=username,
            display_name=display_name,
            nickname=nickname,
        )
    )

    return NicknameResult(username=username, nickname=nickname)


@dataclass(frozen=True, slots=True)
class _RoleChange:
    """Un rol que se da o se quita en Twitch, y cómo quedan los dos después."""

    label: str
    permission: str
    apply: Callable[[], Awaitable[object]]
    after: tuple[bool, bool]
    conflict_hint: tuple[str, str] | None = None


def _plan_role_changes(
    bot: Bot, user_id: str, before: tuple[bool, bool], wanted: tuple[bool, bool]
) -> list[_RoleChange]:
    """Pasos para llegar a los roles pedidos: moderador y VIP, en ese orden.

    Primero se quita y después se da: Twitch no acepta los dos a la vez.
    """
    channel = get_channel(bot)
    (was_mod, was_vip), (is_mod, is_vip) = before, wanted
    changes: list[_RoleChange] = []
    mod, vip = was_mod, was_vip
    if was_mod and not is_mod:
        mod = False
        changes.append(
            _RoleChange(
                "quitar moderación",
                "moderación",
                lambda: channel.remove_moderator(user=user_id),
                (mod, vip),
            )
        )
    if was_vip and not is_vip:
        vip = False
        changes.append(
            _RoleChange(
                "quitar VIP",
                "VIP",
                lambda: channel.remove_vip(user=user_id),
                (mod, vip),
            )
        )
    if is_mod and not was_mod:
        mod = True
        changes.append(
            _RoleChange(
                "agregar moderador",
                "moderación",
                lambda: channel.add_moderator(user=user_id),
                (mod, vip),
                (
                    "vip of this channel",
                    "El usuario ya es VIP del canal y no puede ser moderador "
                    "al mismo tiempo.",
                ),
            )
        )
    if is_vip and not was_vip:
        vip = True
        changes.append(
            _RoleChange(
                "agregar VIP",
                "VIP",
                lambda: channel.add_vip(user=user_id),
                (mod, vip),
                (
                    "moderator of this channel",
                    "El usuario ya es moderador del canal y no puede ser VIP "
                    "al mismo tiempo.",
                ),
            )
        )
    return changes


async def _change_twitch_roles(
    bot: Bot,
    actor: Actor,
    username: str,
    user_id: str,
    before: tuple[bool, bool],
    wanted: tuple[bool, bool],
) -> str | None:
    """Cambia los roles en Twitch y guarda cómo quedaron. Retorna el error, si hubo.

    Si Twitch rechaza un paso, los anteriores ya se hicieron: se guarda lo que quedó.
    """
    changes = _plan_role_changes(bot, user_id, before, wanted)
    if not changes:
        return None
    async with bot.audit.action(
        actor,
        Action.CHANGE_ROLES,
        target=username,
        detail={
            "user_id": user_id,
            "moderator_before": before[0],
            "vip_before": before[1],
            "moderator": wanted[0],
            "vip": wanted[1],
        },
    ) as step:
        error: str | None = None
        roles = before
        for change in changes:
            try:
                await change.apply()
            except twitchio.HTTPException as e:
                LOGGER.error(
                    "Error al %s para %s en Twitch: %s", change.label, username, e
                )
                error = format_role_http_error(
                    change.label,
                    change.permission,
                    e,
                    conflict_hint=change.conflict_hint,
                )
                step.refuse(error)
            except Exception as e:
                LOGGER.exception("Error al %s para %s", change.label, username)
                error = "No se pudo hablar con Twitch. Intenta de nuevo."
                step.fail(type(e).__name__)
            if error:
                step.detail["moderator"], step.detail["vip"] = roles
                break
            roles = change.after
        if roles != before:
            await bot.user_repo.set_moderator_and_vip(
                user_id,
                is_moderator=roles[0],
                is_vip=roles[1],
                cache=bot.ready_user_cache,
            )
    return error


async def action_update_user_roles(
    bot: Bot,
    actor: Actor,
    username: str,
    *,
    is_bot: bool,
    is_moderator: bool,
    is_vip: bool,
) -> UserRolesResult | str:
    """Cambia los roles de una persona en Twitch, y la marca de bot en la app."""
    res = await resolve_user(bot, username)
    user_id = res.user_id
    if not user_id:
        error = (
            res.error
            or f"El usuario '{username}' no existe en Twitch ni en la base de datos."
        )
        await refuse(bot, actor, Action.CHANGE_ROLES, username, error)
        return error
    if user_id == bot.broadcaster.user_id:
        await refuse(bot, actor, Action.CHANGE_ROLES, username, BROADCASTER_ROLES_MSG)
        return BROADCASTER_ROLES_MSG

    cache = bot.ready_user_cache
    current = await bot.user_repo.get_user_roles(user_id, cache=cache) or {}
    was_bot = await bot.user_repo.is_user_bot(user_id, cache=cache)
    is_subscriber = bool(current.get("is_subscriber"))
    before = bool(current.get("is_moderator")), bool(current.get("is_vip"))

    error = await _change_twitch_roles(
        bot, actor, username, user_id, before, (is_moderator, is_vip)
    )
    if error:
        return error
    if is_bot != was_bot:
        async with bot.audit.action(
            actor,
            Action.MARK_AS_BOT,
            target=username,
            detail={"user_id": user_id, "before": was_bot, "after": is_bot},
        ):
            await bot.user_repo.set_user_bot(
                user_id, is_bot, cache=bot.ready_user_cache
            )

    await _sync_irc_user(
        bot,
        user_id,
        username,
        is_moderator=is_moderator,
        is_vip=is_vip,
        is_bot=is_bot,
    )

    display_name = await resolve_display_name(bot, user_id, username)

    await bot.event_bus.emit(
        UserRoleUpdatedEvent(
            user_id=user_id,
            username=username,
            display_name=display_name,
            is_bot=is_bot,
            is_moderator=is_moderator,
            is_vip=is_vip,
            is_subscriber=is_subscriber,
        )
    )

    return UserRolesResult(
        username=username,
        user_id=user_id,
        is_bot=is_bot,
        is_moderator=is_moderator,
        is_vip=is_vip,
        is_subscriber=is_subscriber,
    )


def _note_sync(
    bot: Bot,
    actor: Actor,
    username: str,
    user_id: str,
    updated: bool,
    is_moderator: bool,
    is_vip: bool,
    is_subscriber: bool,
    unread: Sequence[str] = (),
) -> None:
    has_failed = {"moderator", "vip"} <= {*unread}
    bot.audit.enqueue(
        AuditEvent(
            actor,
            Action.SYNC_ROLES,
            Outcome.FAILED if has_failed else Outcome.DONE,
            target=username,
            detail={
                "user_id": user_id,
                "changed": updated,
                "moderator": is_moderator,
                "vip": is_vip,
                "subscriber": is_subscriber,
                "unread": ", ".join(unread) or None,
            },
        )
    )


async def action_sync_user_roles(
    bot: Bot, actor: Actor, username: str
) -> UserRolesResult | str:
    """Consulta Twitch para sincronizar los roles actuales de un usuario."""
    res = await resolve_user(bot, username)
    if not res.user_id:
        return res.error or f"El usuario '{username}' no existe en Twitch."
    user_id = res.user_id
    broadcaster = get_channel(bot)
    broadcaster_id = broadcaster.id

    if user_id == broadcaster_id:
        updated = await bot.user_repo.save_channel_roles(
            user_id,
            is_moderator=True,
            is_vip=False,
            is_subscriber=False,
            sub_tier=None,
            gifter_id=None,
            cache=bot.ready_user_cache,
        )
        _note_sync(bot, actor, username, user_id, updated, True, False, False)
        return UserRolesResult(
            username=username,
            user_id=user_id,
            is_bot=False,
            is_moderator=True,
            is_vip=False,
            is_subscriber=False,
        )

    cache = bot.ready_user_cache
    current_roles = await bot.user_repo.get_user_roles(user_id, cache=cache)
    current_mod = current_roles.get("is_moderator", False) if current_roles else False
    current_vip = current_roles.get("is_vip", False) if current_roles else False

    is_moderator = current_mod
    is_vip = current_vip
    # Lo que Twitch no quiso decir queda como estaba.
    unread: list[str] = []

    try:
        moderators = await broadcaster.fetch_moderators()
        is_moderator = any(m.id == user_id for m in moderators)
    except (twitchio.HTTPException, OSError) as e:  # incluye un corte por demora
        LOGGER.warning(
            "No se pudieron sincronizar moderadores de Twitch para %s: %s", username, e
        )
        unread.append("moderator")

    try:
        vips = await broadcaster.fetch_vips(user_ids=[user_id])
        is_vip = any(v.id == user_id for v in vips)
    except (twitchio.HTTPException, OSError) as e:  # incluye un corte por demora
        LOGGER.warning(
            "No se pudieron sincronizar VIPs de Twitch para %s: %s", username, e
        )
        unread.append("vip")

    is_subscriber = False
    sub_tier = None
    gifter_id = None
    try:
        data = await bot.twitch_http.get_broadcaster_subscriptions(
            token_for=broadcaster_id,
            broadcaster_id=broadcaster_id,
            user_ids=[user_id],
        )
        async for sub in data.subscriptions:
            is_subscriber = True
            sub_tier = sub.tier
            if sub.gift and sub.gifter and sub.gifter.name:
                gifter_id = sub.gifter.id
                gifter_name = sub.gifter.name
                existing = await bot.user_repo.get_user_id_by_name(
                    gifter_name.lower(), cache=bot.ready_user_cache
                )
                if not existing:
                    try:
                        gifter_user = await bot.fetch_user(id=gifter_id)
                        if gifter_user and gifter_user.name:
                            await bot.user_repo.upsert_user(
                                gifter_user.id,
                                gifter_user.name,
                                gifter_user.display_name,
                                cache=bot.ready_user_cache,
                            )
                    except Exception as eg:
                        LOGGER.warning(
                            "No se pudo upsert el gifter %s: %s", gifter_id, eg
                        )
            break
    except twitchio.HTTPException as e:
        if e.status == 404:
            is_subscriber = False
        else:
            is_subscriber = False
            twitch_msg = extract_twitch_error_message(e)
            prefix = (
                "No se pudo comprobar la suscripción"
                if e.status in (401, 403)
                else "Error al obtener suscripción de Twitch"
            )
            LOGGER.warning(
                "%s para %s (HTTP %s): %s",
                prefix,
                username,
                e.status,
                twitch_msg,
            )
    except Exception as e:
        LOGGER.warning(
            "Error inesperado al comprobar suscripción para %s: %s",
            username,
            e,
        )

    is_bot = await bot.user_repo.is_user_bot(user_id, cache=bot.ready_user_cache)

    updated = await bot.user_repo.save_channel_roles(
        user_id,
        is_moderator=is_moderator,
        is_vip=is_vip,
        is_subscriber=is_subscriber,
        sub_tier=sub_tier,
        gifter_id=gifter_id,
        cache=bot.ready_user_cache,
    )

    _note_sync(
        bot,
        actor,
        username,
        user_id,
        updated,
        is_moderator,
        is_vip,
        is_subscriber,
        unread,
    )

    if updated:
        await _sync_irc_user(
            bot,
            user_id,
            username,
            is_moderator=is_moderator,
            is_vip=is_vip,
            is_bot=is_bot,
            is_subscriber=is_subscriber,
            sub_tier=sub_tier,
            update_sub_tier=True,
        )

        display_name = await resolve_display_name(bot, user_id, username)

        await bot.event_bus.emit(
            UserRoleUpdatedEvent(
                user_id=user_id,
                username=username,
                display_name=display_name,
                is_bot=is_bot,
                is_moderator=is_moderator,
                is_vip=is_vip,
                is_subscriber=is_subscriber,
            )
        )

    return UserRolesResult(
        username=username,
        user_id=user_id,
        is_bot=is_bot,
        is_moderator=is_moderator,
        is_vip=is_vip,
        is_subscriber=is_subscriber,
        sub_tier=sub_tier,
        gifter_id=gifter_id,
    )
