"""Endpoints de la API REST relativos al Agente IA."""

from __future__ import annotations

from datetime import datetime

from starlette.requests import Request
from starlette.responses import Response

from bot_tv.actions.agent import (
    action_clear_agent_chat,
    action_get_models,
    action_get_rpm_status,
    action_switch_model,
    action_talk,
)
from bot_tv.events import AgentResponseEvent
from bot_tv.web.api.helpers import (
    _err,
    _get_str,
    _ok,
    _parse_body,
    get_actor,
    get_agent,
    get_bot,
)


async def endpoint_switch_model(request: Request) -> Response:
    agent = get_agent(request)
    body = await _parse_body(request)
    model = _get_str(body, "model")
    if not model:
        return _err("Campo 'model' requerido.")

    message = await action_switch_model(agent, get_actor(request), model)
    return _ok({"message": message, "current_model": agent.current_model})


async def endpoint_talk(request: Request) -> Response:
    agent = get_agent(request)
    bot = get_bot(request)
    event_bus = bot.event_bus

    body = await _parse_body(request)
    message = _get_str(body, "message")
    if not message:
        return _err("Campo 'message' requerido.")

    # Sin canal, el propio. Otro, solo si está abierto y se modera.
    channel_id = _get_str(body, "channel")
    is_own = channel_id in ("", bot.broadcaster.user_id)
    other = None if is_own else await bot.moderated.open(channel_id)

    result = await action_talk(agent, get_actor(request), message, other)

    await event_bus.emit(
        AgentResponseEvent(
            timestamp=datetime.now().isoformat(),
            question=message,
            response=result.response,
            model=result.model,
            channel=result.channel,
        ),
        keep=not result.is_forgotten,
    )

    return _ok({"response": result.response, "model": result.model})


async def endpoint_clear_agent_chat(request: Request) -> Response:
    """Limpia la memoria conversacional del agente."""
    agent = get_agent(request)
    action_clear_agent_chat(agent, get_actor(request))
    return _ok({"message": "Historial de conversación limpiado."})


async def endpoint_get_rpm(request: Request) -> Response:
    agent = get_agent(request)
    show_all = request.query_params.get("all", "").lower() in ("1", "true", "yes")
    statuses = action_get_rpm_status(agent, show_all)
    return _ok(
        {
            "statuses": [
                {
                    "model": s.model,
                    "display_name": s.display_name,
                    "rpm_used": s.rpm_used,
                    "rpm_limit": s.rpm_limit,
                    "rpd_used": s.rpd_used,
                    "rpd_limit": s.rpd_limit,
                    "is_blocked": s.is_blocked,
                    "blocked_reason": s.blocked_reason,
                    "next_slot_in": s.next_slot_in,
                }
                for s in statuses
            ],
        }
    )


async def endpoint_get_models(request: Request) -> Response:
    infos = action_get_models()
    return _ok(
        [
            {
                "name": m.name,
                "display_name": m.display_name,
                "enabled": m.enabled,
                "rpm_limit": m.rpm_limit,
                "rpd_limit": m.rpd_limit,
            }
            for m in infos
        ]
    )
