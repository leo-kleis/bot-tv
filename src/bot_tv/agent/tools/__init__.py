from __future__ import annotations

from typing import TYPE_CHECKING

from bot_tv.agent.tools._helpers import AgentToolFn, AskerFn
from bot_tv.agent.tools.channel_users import build_channel_user_tools
from bot_tv.agent.tools.channels import AskedChannel
from bot_tv.agent.tools.chat import build_chat_tools
from bot_tv.agent.tools.stream import build_stream_tools
from bot_tv.agent.tools.users import build_user_tools

if TYPE_CHECKING:
    from bot_tv.bot import Bot


def build_agent_tools(
    bot: Bot, get_asker: AskerFn, asked: AskedChannel
) -> list[AgentToolFn]:
    """Construye y consolida todas las herramientas del agente divididas
    por dominios.
    """
    tools: list[AgentToolFn] = []
    tools.extend(build_stream_tools(bot, get_asker, asked))
    tools.extend(build_channel_user_tools(bot, asked))
    tools.extend(build_user_tools(bot, asked))
    tools.extend(build_chat_tools(bot, asked))
    return tools


__all__ = ["AskedChannel", "build_agent_tools"]
