"""Acciones relativas al Agente de IA."""

from __future__ import annotations

from typing import TYPE_CHECKING

from bot_tv.actions.models import AgentTalkResult, ModelInfo
from bot_tv.agent.models import AVAILABLE_MODELS
from bot_tv.audit import Action, Actor, AuditEvent

if TYPE_CHECKING:
    from bot_tv.agent import TalkAgent
    from bot_tv.agent.rate_limiter import RateLimitStatus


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


async def action_talk(agent: TalkAgent, actor: Actor, message: str) -> AgentTalkResult:
    """Le pregunta al agente. En el registro no va la pregunta ni la respuesta."""
    answer = await agent.chat(message, actor)
    agent.bot.audit.enqueue(
        AuditEvent(
            actor,
            Action.ASK_AGENT,
            answer.outcome,
            detail={"model": answer.model, "characters": len(message)},
        )
    )
    return AgentTalkResult(response=answer.text.strip(), model=agent.current_model)


def action_clear_agent_chat(agent: TalkAgent, actor: Actor) -> None:
    """Limpia el historial conversacional del agente."""
    agent.clear_history()
    agent.bot.audit.enqueue(AuditEvent(actor, Action.CLEAR_CONVERSATION))
