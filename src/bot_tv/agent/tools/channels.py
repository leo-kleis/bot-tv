"""De qué canal se habla en cada pregunta al agente.

Lo decide el código, no el modelo: el modelo lee textos de desconocidos.
"""

from __future__ import annotations

import contextlib
from collections.abc import Generator
from typing import TYPE_CHECKING, Final

from bot_tv.visited.errors import VisitError

if TYPE_CHECKING:
    from bot_tv.bot import Bot
    from bot_tv.visited import OtherChannel

READ_OTHER_MSG: Final[str] = (
    "En esta conversación se consultó otro canal, así que desde aquí no se cambia nada "
    "del propio. El operador puede hacerlo en Stream, o limpiar la conversación y "
    "pedirlo de nuevo."
)


class AskedChannel:
    """El propio, o el que el operador tiene abierto y modera."""

    def __init__(self, bot: Bot) -> None:
        self._bot = bot
        self._chosen: OtherChannel | None = None
        self._remembers_other = False
        # El otro canal, si alguna herramienta ya lo leyó en esta pregunta.
        self.was_read: OtherChannel | None = None

    @contextlib.contextmanager
    def asking(
        self, chosen: OtherChannel | None, *, remembers_other: bool
    ) -> Generator[None]:
        """Lo que se eligió en la pantalla vale solo para esta pregunta."""
        self._chosen, self._remembers_other = chosen, remembers_other
        self.was_read = None
        try:
            yield
        finally:
            self._chosen = None

    async def pick(self, name: str | None) -> OtherChannel | None:
        """El que nombró el modelo o, si no, el elegido. None es el canal propio.

        Falla con `VisitError`, que le dice al modelo qué responder.
        """
        wanted = (name or "").strip()
        if not wanted:
            other = self._chosen
            if other is not None:
                # Por la puerta otra vez: mientras esperaba se pudo salir de él.
                other = await self._bot.moderated.open(other.channel.channel_id)
        elif self._is_own(wanted):
            other = None
        else:
            other = await self._open(wanted)
        if other is not None:
            self.was_read = other
        return other

    @property
    def is_tainted(self) -> bool:
        """Lo que se responda ahora puede llevar algo de otro canal."""
        return self.was_read is not None or self._remembers_other

    def require_only_own(self) -> None:
        """Antes de cambiar algo del canal propio.

        Lo que se leyó de otro canal lo escribieron desconocidos y sigue en la
        conversación: podría estar pidiendo el cambio.
        """
        if self._chosen or self.is_tainted:
            raise VisitError(READ_OTHER_MSG)

    async def describe(self) -> str:
        """Los canales que puede nombrar, para la pregunta. Solo usuarios de Twitch."""
        moderated = self._bot.moderated
        own = self._bot.broadcaster.username
        chosen = self._chosen.channel.login if self._chosen else own
        lines = [
            "CANALES:",
            f"- Propio: {own}",
            f"- Elegido para esta pregunta: {chosen}",
        ]
        try:
            channels = await moderated.get_all()
        except VisitError as e:
            return "\n".join([*lines, f"- No se sabe en qué otros modera: {e}"])
        open_id = moderated.open_channel_id
        opened = [c.login for c in channels if c.channel_id == open_id]
        closed = [c.login for c in channels if c.channel_id != open_id]
        lines.append(f"- Abierto y se puede consultar: {opened[0] if opened else '-'}")
        lines.append(f"- También modera, sin abrir: {', '.join(closed) or '-'}")
        return "\n".join(lines)

    def _is_own(self, name: str) -> bool:
        return name.lstrip("@#").casefold() == self._bot.broadcaster.username.casefold()

    async def _open(self, name: str) -> OtherChannel:
        moderated = self._bot.moderated
        found = await moderated.find(name)
        if not found:
            logins = ", ".join(c.login for c in await moderated.get_all())
            raise VisitError(
                "El operador no modera ningún canal con ese nombre. "
                f"Modera: {logins or 'ninguno'}."
            )
        if len(found) > 1:
            logins = ", ".join(c.login for c in found)
            raise VisitError(f"Calzan varios canales: {logins}. Pregunta cuál.")
        if found[0].channel_id != moderated.open_channel_id:
            raise VisitError(
                f"El operador modera {found[0].login}, pero no lo tiene abierto. Para "
                "consultarlo debe abrirlo en 'Otro canal'."
            )
        return await moderated.open(found[0].channel_id)
