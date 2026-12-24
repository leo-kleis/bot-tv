"""Con qué rol se entra a un canal.

Twitch lo dice por el chat antiguo (IRC) apenas se entra, sin escribir nada: en un
`USERSTATE` con las insignias de la cuenta. Por los eventos solo se sabe al escribir.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import Collection

from bot_tv.events import VisitRole

LOGGER = logging.getLogger(__name__)

_HOST, _PORT = "irc.chat.twitch.tv", 6697
_WAIT_SECONDS = 8.0


async def read_role(token: str, login: str, channel: str) -> VisitRole:
    """Entra un momento y mira. Si Twitch no contesta, sin rol: se sabrá al escribir."""
    try:
        async with asyncio.timeout(_WAIT_SECONDS):
            return await _ask(token, login, channel)
    except OSError as e:  # incluye que no conteste a tiempo
        LOGGER.warning("Twitch no dijo el rol en el canal: %s", type(e).__name__)
        return VisitRole.NONE


async def _ask(token: str, login: str, channel: str) -> VisitRole:
    reader, writer = await asyncio.open_connection(_HOST, _PORT, ssl=True)
    try:
        for command in (
            "CAP REQ :twitch.tv/tags twitch.tv/commands",
            f"PASS oauth:{token}",
            f"NICK {login}",
            f"JOIN #{channel}",
        ):
            writer.write(f"{command}\r\n".encode())
        await writer.drain()
        while line := await reader.readline():
            text = line.decode(errors="replace").strip()
            if text.startswith("PING"):
                writer.write(f"PONG{text[4:]}\r\n".encode())
            elif text.startswith("@") and " USERSTATE #" in text:
                return parse_userstate(text)
            elif " NOTICE " in text:  # no deja entrar: la cuenta está baneada ahí
                break
        return VisitRole.NONE
    finally:
        writer.close()
        with contextlib.suppress(OSError):
            await writer.wait_closed()


def parse_userstate(line: str) -> VisitRole:
    """`@badges=vip/1,subscriber/12;mod=0;... :tmi.twitch.tv USERSTATE #canal`"""
    tags = {}
    for tag in line[1:].partition(" ")[0].split(";"):
        name, _, value = tag.partition("=")
        tags[name] = value
    badges = [badge.partition("/")[0] for badge in tags.get("badges", "").split(",")]
    if tags.get("mod") == "1":
        badges.append("moderator")
    return role_from_badges(badges)


def role_from_badges(badges: Collection[str]) -> VisitRole:
    """A partir de las insignias que Twitch le pone a la cuenta en ese canal."""
    names = set(badges)
    if names & {"moderator", "lead_moderator"}:
        return VisitRole.MODERATOR
    if "vip" in names:
        return VisitRole.VIP
    if names & {"subscriber", "founder"}:
        return VisitRole.SUBSCRIBER
    return VisitRole.NONE
