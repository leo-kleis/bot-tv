from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import Callable
from dataclasses import replace as dataclass_replace
from datetime import datetime
from typing import TYPE_CHECKING

import twitchio

from bot_tv.events import TwitchIRCStatusEvent, UserJoinEvent, UserPartEvent
from bot_tv.utils.colors import get_chatter_rgb

if TYPE_CHECKING:
    import asyncpg

    from bot_tv.bot import Bot

LOGGER = logging.getLogger(__name__)

_MAX_CONNECTED_USERS = 2000
_MAX_PARTED_USERS = 500

_FIRST_RETRY_SECONDS = 2.0
_MAX_RETRY_SECONDS = 60.0
_WELCOME_COMMAND = " 001 "
_REJECTED_NOTICES = ("login authentication failed", "improperly formatted auth")


class IRCLoginError(Exception):
    """Twitch no aceptó el token del bot en el chat."""


def _store_bounded_user[T](
    store: dict[str, T], key: str, value: T, max_size: int
) -> None:
    """Inserta o refresca una entrada manteniendo un límite máximo ordenado."""
    store.pop(key, None)
    store[key] = value
    while len(store) > max_size:
        oldest_key = next(iter(store))
        store.pop(oldest_key, None)


def _format_detail_role(
    *,
    user_id: str | None,
    broadcaster_id: str,
    bot_id: str | None,
    is_bot: bool,
    followed_at: str | None,
    unfollowed_at: str | None,
) -> str:
    """Calcula la etiqueta de rol de usuario cuando la caché aún no está lista."""
    if not user_id:
        return "Visita"
    if user_id == broadcaster_id:
        return "Broadcaster"
    if (bot_id and user_id == bot_id) or is_bot:
        return "Bot"
    if followed_at and unfollowed_at is None:
        with contextlib.suppress(ValueError):
            dt = datetime.fromisoformat(followed_at.replace("Z", "+00:00"))
            return dt.astimezone().strftime("%d/%m/%y")
    return "Visita"


class TwitchIRCClient:
    def __init__(
        self,
        bot: Bot,
        database: asyncpg.Pool,
        bot_username: str,
        get_token: Callable[[], str | None],
        canales: list[str],
    ) -> None:
        """`get_token` se consulta en cada conexión: el token cambia con el tiempo."""
        self.bot = bot
        self.database = database
        self.bot_username = bot_username.lower()
        self._get_token = get_token
        self._retry_seconds = _FIRST_RETRY_SECONDS
        self.canales = [c.lower() for c in canales]
        self.writer: asyncio.StreamWriter | None = None
        self.reader: asyncio.StreamReader | None = None
        self.broadcaster: twitchio.PartialUser | None = None
        self.connected_event = asyncio.Event()
        self.connected_users: dict[str, UserJoinEvent] = {}
        self.parted_users: dict[str, UserPartEvent] = {}
        self._resolving_users: set[str] = set()
        self._tasks: set[asyncio.Task[None]] = set()
        self._running = True
        self.is_connected = False

    async def close(self) -> None:
        """Detiene el cliente IRC, cierra la conexión y cancela tareas pendientes."""
        self._running = False
        for task in list(self._tasks):
            if not task.done():
                task.cancel()
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)
        if self.writer:
            with contextlib.suppress(Exception):
                self.writer.close()
                await self.writer.wait_closed()
            self.writer = None
        self.reader = None
        self.is_connected = False

    async def _emit_status(self, connected: bool) -> None:
        """Emite el estado actual de la conexión de IRC al EventBus."""
        await self.bot.event_bus.emit(TwitchIRCStatusEvent(connected=connected))

    async def connect(self) -> None:
        """Conecta al servidor de IRC de Twitch y mantiene el loop con reconexiones."""
        self._running = True
        self._retry_seconds = _FIRST_RETRY_SECONDS

        while self._running:
            self.connected_users.clear()
            self.parted_users.clear()
            self.is_connected = False
            self.connected_event.clear()
            await self._emit_status(connected=False)

            LOGGER.info("Conectando a irc.chat.twitch.tv:6697...")
            try:
                token = self._get_token()
                if token is None:
                    raise IRCLoginError("la cuenta del bot no tiene una sesión vigente")
                self.reader, self.writer = await asyncio.open_connection(
                    "irc.chat.twitch.tv", 6697, ssl=True
                )

                self._send(f"PASS oauth:{token}")
                self._send(f"NICK {self.bot_username}")
                self._send("CAP REQ :twitch.tv/membership")

                for canal in self.canales:
                    self._send(f"JOIN #{canal}")

                await self._listen()

            except (IRCLoginError, OSError) as e:
                LOGGER.warning(
                    "Sin conexión al chat de Twitch (reintentando en %.0fs): %s",
                    self._retry_seconds,
                    e,
                )
                self.connected_event.set()  # Evitar bloquear el arranque del bot
            except Exception:
                LOGGER.exception(
                    "Error en la conexión IRC (reintentando en %.0fs)",
                    self._retry_seconds,
                )
                self.connected_event.set()  # Evitar bloquear el arranque del bot

            self.is_connected = False
            await self._emit_status(connected=False)

            if self.writer:
                with contextlib.suppress(Exception):
                    self.writer.close()
                    await self.writer.wait_closed()
                self.writer = None
            self.reader = None

            if not self._running:
                break

            await asyncio.sleep(self._retry_seconds)
            self._retry_seconds = min(self._retry_seconds * 2, _MAX_RETRY_SECONDS)

    async def _handle_welcome(self) -> None:
        """Twitch aceptó el token: recién ahora se escucha quién entra y sale."""
        LOGGER.info("Escuchando entradas y salidas en: %s", ", ".join(self.canales))
        self.is_connected = True
        self.connected_event.set()
        self._retry_seconds = _FIRST_RETRY_SECONDS
        await self._emit_status(connected=True)

    def _send(self, message: str) -> None:
        if self.writer:
            clean = message.replace("\r", "").replace("\n", "")
            self.writer.write(f"{clean}\r\n".encode())

    async def _listen(self) -> None:
        if not self.reader:
            return

        while not self.reader.at_eof():
            try:
                line_bytes = await self.reader.readline()
                if not line_bytes:
                    break
                line = line_bytes.decode("utf-8", errors="replace").strip()

                if line.startswith("PING"):
                    self._send(line.replace("PING", "PONG", 1))
                    continue

                if not self.is_connected:
                    if _WELCOME_COMMAND in line:
                        await self._handle_welcome()
                        continue
                    if any(text in line.lower() for text in _REJECTED_NOTICES):
                        raise IRCLoginError("Twitch rechazó el token del bot")

                await self._process_line(line)
            except IRCLoginError:
                raise
            except Exception as e:
                LOGGER.error("Error procesando línea: %s", e)

        LOGGER.warning("Conexión cerrada.")

    async def _process_line(self, line: str) -> None:
        if "!" not in line or "@" not in line:
            return

        partes = line.split("!")
        if len(partes) > 1 and partes[0].startswith(":"):
            usuario = partes[0][1:].lower()

            if " JOIN #" in line:
                await self._handle_event(usuario, "JOIN")
            elif " PART #" in line:
                await self._handle_event(usuario, "PART")

    async def sync_user_state(
        self,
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
        """Actualiza en memoria y emite UserJoinEvent de un usuario en IRC."""
        key = (
            user_id
            if user_id in self.connected_users
            else (
                username.lower() if username.lower() in self.connected_users else None
            )
        )
        if not key:
            u_lower = username.lower()
            for k, v in self.connected_users.items():
                if (user_id and v.user_id == user_id) or v.username.lower() == u_lower:
                    key = k
                    break

        if key:
            u = self.connected_users[key]
            updated_u = dataclass_replace(
                u,
                nickname=nickname if update_nickname else u.nickname,
                role=role if (update_role and role is not None) else u.role,
                is_bot=is_bot if is_bot is not None else u.is_bot,
                is_moderator=(
                    is_moderator if is_moderator is not None else u.is_moderator
                ),
                is_vip=is_vip if is_vip is not None else u.is_vip,
                is_subscriber=(
                    is_subscriber if is_subscriber is not None else u.is_subscriber
                ),
                sub_tier=sub_tier if update_sub_tier else u.sub_tier,
            )
            target_key = user_id or key
            if target_key != key:
                self.connected_users.pop(key, None)
            _store_bounded_user(
                self.connected_users, target_key, updated_u, _MAX_CONNECTED_USERS
            )
            await self.bot.event_bus.emit(updated_u)

    async def _resolve_and_cache_new_user(self, usuario: str) -> None:
        """Resuelve en background datos para usuarios no presentes en caché."""
        try:
            twitch_user = await self.bot.fetch_user(login=usuario)
            if twitch_user:
                uid = twitch_user.id
                display_name = twitch_user.display_name
                await self.bot.user_repo.upsert_user(
                    uid,
                    twitch_user.name or usuario,
                    display_name,
                    cache=self.bot.ready_user_cache,
                )
        except Exception as e:
            LOGGER.debug(
                "No se pudo resolver usuario nuevo %s en background: %s", usuario, e
            )
        finally:
            self._resolving_users.discard(usuario)

    async def _handle_event(self, usuario: str, action: str) -> None:
        if usuario == self.bot_username:
            return

        cache = self.bot.ready_user_cache
        user_id: str | None = None
        display_name = usuario
        nickname: str | None = None
        role = "Visita"
        is_bot = False
        is_mod = False
        is_vip = False
        is_sub = False
        sub_tier: str | None = None

        if cache is not None:
            user_id = cache.get_user_id_by_name(usuario)
            user_data = cache.get_user(user_id) if user_id else None
            display_name = (
                user_data.get("display_name") if user_data else None
            ) or usuario
            nickname = user_data.get("nickname") if user_data else None
            role = cache.get_display_role(
                user_id, self.bot.owner_id or "", self.bot.separate_bot_id
            )
            is_bot = (user_id == self.bot.separate_bot_id) or (
                cache.is_user_bot(user_id) if user_id else False
            )
            if user_id:
                roles = cache.get_user_roles(user_id, str(self.bot.owner_id))
                if roles:
                    is_mod = bool(roles.get("is_moderator", False))
                    is_vip = bool(roles.get("is_vip", False))
                    is_sub = bool(roles.get("is_subscriber", False))
                    sub_tier = roles.get("sub_tier")
        else:
            channel_id = self.bot.owner_id or ""
            if not channel_id:
                channels = await self.bot.get_channels()
                channel_id = channels[0]["user_id"] if channels else ""
            detail = (
                await self.bot.user_repo.get_user_detail_by_name(
                    usuario, channel_id, cache=None
                )
                if channel_id
                else None
            )
            if detail:
                user_id = detail.get("user_id")
                display_name = detail.get("display_name") or usuario
                nickname = detail.get("nickname")
                is_bot = (user_id == self.bot.separate_bot_id) or bool(
                    detail.get("is_bot", False)
                )
                is_mod = bool(detail.get("is_moderator", False))
                is_vip = bool(detail.get("is_vip", False))
                is_sub = bool(detail.get("is_subscriber", False))
                sub_tier = detail.get("sub_tier")
                role = _format_detail_role(
                    user_id=user_id,
                    broadcaster_id=channel_id,
                    bot_id=self.bot.separate_bot_id,
                    is_bot=is_bot,
                    followed_at=detail.get("followed_at"),
                    unfollowed_at=detail.get("unfollowed_at"),
                )

        if not user_id and action == "JOIN" and usuario not in self._resolving_users:
            # Si el usuario no estaba en caché ni DB, resolverlo en background
            self._resolving_users.add(usuario)
            task = asyncio.create_task(self._resolve_and_cache_new_user(usuario))
            self._tasks.add(task)
            task.add_done_callback(self._tasks.discard)

        r, g, b = get_chatter_rgb(None, usuario)
        user_key = user_id or usuario

        if action == "JOIN":
            join_event = UserJoinEvent(
                timestamp=datetime.now().astimezone().isoformat(),
                user_id=user_id,
                username=usuario,
                display_name=display_name,
                nickname=nickname,
                color_rgb=(r, g, b),
                role=role,
                is_bot=is_bot,
                is_moderator=is_mod,
                is_vip=is_vip,
                is_subscriber=is_sub,
                sub_tier=sub_tier,
            )
            _store_bounded_user(
                self.connected_users, user_key, join_event, _MAX_CONNECTED_USERS
            )
            self.parted_users.pop(user_key, None)
            if user_id:
                self.parted_users.pop(user_id, None)
            self.parted_users.pop(usuario, None)

            await self.bot.event_bus.emit(join_event)
        else:
            part_event = UserPartEvent(
                timestamp=datetime.now().astimezone().isoformat(),
                user_id=user_id,
                username=usuario,
                display_name=display_name,
                nickname=nickname,
                color_rgb=(r, g, b),
                role=role,
            )
            self.connected_users.pop(user_key, None)
            if user_id:
                self.connected_users.pop(user_id, None)
            self.connected_users.pop(usuario, None)
            _store_bounded_user(
                self.parted_users, user_key, part_event, _MAX_PARTED_USERS
            )

            await self.bot.event_bus.emit(part_event)
