"""Acciones relativas al Agente de IA."""

from __future__ import annotations

from typing import TYPE_CHECKING

from bot_tv.actions.models import AgentTalkResult, ModelInfo
from bot_tv.agent.models import AVAILABLE_MODELS
from bot_tv.audit import Action, Actor, AuditEvent
from bot_tv.audit.events import DetailValue
from bot_tv.events import AgentResponseEvent

if TYPE_CHECKING:
    from bot_tv.agent import TalkAgent
    from bot_tv.agent.rate_limiter import RateLimitStatus
    from bot_tv.visited import OtherChannel


def action_get_rpm_status(
    agent: TalkAgent, show_all: bool = False
) -> list[RateLimitStatus]:
    """Retorna el estado RPM del modelo activo o de todos los modelos."""
    if show_all:
        return agent.get_all_rpm_status()
    return [agent.get_rpm_status()]


def action_get_models() -> list[ModelInfo]:
    """Lista todos los modelos con sus límites y disponibilidad."""
    return [
        ModelInfo(
            name=name,
            display_name=cfg.display_name,
            enabled=cfg.enabled,
            rpm_limit=cfg.rpm_limit,
            rpd_limit=cfg.rpd_limit,
        )
        for name, cfg in AVAILABLE_MODELS.items()
    ]


async def action_switch_model(agent: TalkAgent, actor: Actor, model: str) -> str:
    """Cambia el modelo activo. Retorna mensaje descriptivo del resultado."""
    before = agent.current_model
    async with agent.bot.audit.action(
        actor, Action.CHANGE_MODEL, target=model, detail={"before": before}
    ) as step:
        message = await agent.switch_model(model)
        if agent.current_model != model:
            step.refuse(message)
    return message


async def action_talk(
    agent: TalkAgent, actor: Actor, message: str, other: OtherChannel | None = None
) -> AgentTalkResult:
    """Le pregunta al agente. En el registro no va la pregunta ni la respuesta."""
    answer = await agent.chat(message, actor, other)
    detail: dict[str, DetailValue] = {
        "model": answer.model,
        "characters": len(message),
    }
    if answer.channel:
        detail["channel"] = answer.channel.login
    agent.bot.audit.enqueue(
        AuditEvent(
            actor,
            Action.ASK_AGENT,
            answer.outcome,
            detail=detail,
        )
    )
    return AgentTalkResult(
        response=answer.text.strip(),
        model=agent.current_model,
        channel=answer.channel.display_name if answer.channel else None,
        is_forgotten=answer.is_forgotten,
    )


def action_clear_agent_chat(agent: TalkAgent, actor: Actor) -> None:
    """Limpia la conversación: ni el agente ni una pantalla que llega la recuerdan."""
    agent.clear_history()
    agent.bot.event_bus.forget(lambda event: isinstance(event, AgentResponseEvent))
    agent.bot.audit.enqueue(AuditEvent(actor, Action.CLEAR_CONVERSATION))
