"""Los canales ajenos donde modera la cuenta del streamer, y lo que se ve de ellos.

Es la única puerta a los datos de otro canal: la usan la API y el agente.
"""

from __future__ import annotations

import asyncio
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from bot_tv.auth.scopes import MODERATED_SCOPE
from bot_tv.database.repositories.base import to_iso_str
from bot_tv.database.repositories.other_channel_repo import OtherChannelRepository
from bot_tv.database.user_cache import UserMemoryCache
from bot_tv.events import VisitRole
from bot_tv.visited.errors import (
    NO_MODERATED_SCOPE_MSG,
    NOT_MODERATOR_MSG,
    NOT_OPEN_MSG,
    VisitError,
    twitch_errors,
)

if TYPE_CHECKING:
    from collections.abc import Awaitable, Callable

    from twitchio.models.channels import ChannelFollowers

    from bot_tv.bot import Bot
    from bot_tv.visited.chat import VisitedChat

# Quien deja de moderar pierde el acceso a más tardar en este tiempo.
_LIST_SECONDS = 5 * 60.0
_LIST_TIMEOUT = 10.0
# Al que acaban de nombrar no se le hace esperar esos minutos.
_FRESH_LIST_SECONDS = 15.0
_FOLLOWERS_SECONDS = 15 * 60.0
_PEOPLE_SECONDS = 60.0
_MAX_PER_REQUEST = 100
# Twitch entrega 100 por consulta, del más nuevo al más antiguo.
_MAX_FOLLOWERS = 5000
_LOGIN = re.compile(r"[a-z0-9_]{1,25}")
_TWITCH_ADDRESS = re.compile(r"^(https?://)?((www|m)\.)?twitch\.tv/", re.IGNORECASE)


@dataclass(frozen=True, slots=True)
class ModeratedChannel:
    channel_id: str
    login: str
    display_name: str


@dataclass(frozen=True, slots=True)
class Follower:
    user_id: str
    username: str
    display_name: str
    followed_at: datetime


@dataclass(frozen=True, slots=True)
class Followers:
    total: int
    newest: list[Follower]
    # Falso si hay más que los que se leyeron.
    is_complete: bool


class _Remembered[T]:
    """Algo que cuesta pedir: se recuerda un rato, y quienes coinciden lo comparten."""

    def __init__(self, seconds: float, load: Callable[[], Awaitable[T]]) -> None:
        self._seconds = seconds
        self._load = load
        self._lock = asyncio.Lock()
        self._found: tuple[float, T] | None = None

    async def get(self) -> T:
        async with self._lock:
            if self._found and time.monotonic() - self._found[0] < self._seconds:
                return self._found[1]
            value = await self._load()
            self._found = (time.monotonic(), value)
            return value

    def forget(self, older_than: float = 0.0) -> None:
        if self._found and time.monotonic() - self._found[0] >= older_than:
            self._found = None


class ModeratedChannels:
    """Existe solo con la cuenta del streamer: la del bot no llega a estos datos."""

    def __init__(self, bot: Bot) -> None:
        self._bot = bot
        # Lo entrega `BotRuntime`. Sin él no hay ningún canal abierto.
        self.visited: VisitedChat | None = None
        self._list = _Remembered(_LIST_SECONDS, self._fetch_list)
        self._other: OtherChannel | None = None

    async def get_all(self) -> list[ModeratedChannel]:
        """Donde modera hoy, según Twitch, por nombre."""
        return await self._list.get()

    @property
    def open_channel_id(self) -> str | None:
        """El que la persona tiene abierto, lo modere o no."""
        visit = self.visited.visit if self.visited else None
        return visit.channel_id if visit else None

    async def open(self, channel_id: str) -> OtherChannel:
        """Solo el que está abierto, y si lo modera.

        Falla con `VisitError` si no, o si Twitch no lo pudo decir.
        """
        if self.visited is None or channel_id != self.open_channel_id:
            raise VisitError(NOT_OPEN_MSG)
        found = await self._find_open(channel_id)
        visit = self.visited.visit
        if found is None and visit and visit.role is VisitRole.MODERATOR:
            # Lo acaban de nombrar: la lista que se recordaba es de antes.
            self._list.forget(older_than=_FRESH_LIST_SECONDS)
            found = await self._find_open(channel_id)
        if found is None:
            raise VisitError(NOT_MODERATOR_MSG)
        # Lo último que se escribió también cuenta.
        await self.visited.flush()
        if self._other is None or self._other.channel != found:
            self._other = OtherChannel(self._bot, found)
        return self._other

    async def _find_open(self, channel_id: str) -> ModeratedChannel | None:
        channels = await self.get_all()
        return next((c for c in channels if c.channel_id == channel_id), None)

    async def find(self, name: str) -> list[ModeratedChannel]:
        """Donde modera, por un nombre escrito a la rápida. Uno exacto gana."""
        wanted = _TWITCH_ADDRESS.sub("", name.strip()).strip("@#/ ").casefold()
        if not wanted:
            return []
        channels = await self.get_all()
        for exact in (
            [c for c in channels if c.login.casefold() == wanted],
            [c for c in channels if c.display_name.casefold() == wanted],
        ):
            if exact:
                return exact
        return [
            c
            for c in channels
            if wanted in c.login.casefold() or wanted in c.display_name.casefold()
        ]

    def forget_people(self) -> None:
        """Alguien pidió no quedar: tampoco en lo que se recordaba."""
        if self._other is not None:
            self._other.forget_people()

    async def _fetch_list(self) -> list[ModeratedChannel]:
        me = self._bot.broadcaster
        if MODERATED_SCOPE not in me.scopes:
            raise VisitError(NO_MODERATED_SCOPE_MSG)
        # El agente la pide en cada pregunta, y no contesta otra entretanto.
        async with twitch_errors(), asyncio.timeout(_LIST_TIMEOUT):
            pages = self._bot.create_partialuser(me.user_id).fetch_moderated_channels(
                first=_MAX_PER_REQUEST
            )
            # El propio tiene su lugar aparte.
            found = [user async for user in pages if user.id != me.user_id]
            names: dict[str, str] = {}
            # La lista trae solo el usuario, no el nombre que se muestra.
            for start in range(0, len(found), _MAX_PER_REQUEST):
                users = await self._bot.fetch_users(
                    ids=[user.id for user in found[start : start + _MAX_PER_REQUEST]],
                    token_for=me.user_id,
                )
                names |= {user.id: user.display_name or "" for user in users}
        return sorted(
            (
                ModeratedChannel(
                    user.id,
                    user.name or user.id,
                    names.get(user.id) or user.name or user.id,
                )
                for user in found
            ),
            key=lambda channel: channel.display_name.casefold(),
        )


@dataclass(slots=True)
class _People:
    """Quienes siguen el canal y quienes escribieron, juntos."""

    followers: Followers
    writers: dict[str, dict[str, Any]]
    # Las mismas personas, con los filtros y el orden de la Comunidad propia.
    cache: UserMemoryCache
    # Los apodos y las marcas de bot que puso la cuenta.
    labels: dict[str, dict[str, Any]]
    by_id: dict[str, dict[str, Any]] = field(default_factory=dict)

    @property
    def users(self) -> list[dict[str, Any]]:
        return list(self.by_id.values())

    def describe(self, user_id: str, follower: Follower | None) -> dict[str, Any]:
        """Alguien que sigue el canal, que escribió en él, o las dos cosas."""
        writer, label = self.writers.get(user_id, {}), self.labels.get(user_id, {})
        # El nombre de Twitch es el de hoy; el otro, el de su último mensaje.
        return {
            "user_id": user_id,
            "username": follower.username if follower else writer["username"],
            "display_name": (
                follower.display_name if follower else writer["display_name"]
            ),
            "nickname": label.get("nickname"),
            "is_bot": label.get("is_bot", False),
            "is_moderator": writer.get("is_moderator", False),
            "is_vip": writer.get("is_vip", False),
            "is_subscriber": writer.get("is_subscriber", False),
            "followed_at": follower.followed_at if follower else None,
        }

    def count_messages(self, user_id: str | None = None) -> int:
        """Los de una persona o, sin decir cuál, los de todas."""
        if user_id is None:
            return sum(writer["message_count"] for writer in self.writers.values())
        return self.writers.get(user_id, {}).get("message_count", 0)

    def is_follow_known(self, user: dict[str, Any]) -> bool:
        """En un canal grande no se leen todos los seguidores: puede no saberse."""
        return user["followed_at"] is not None or self.followers.is_complete


class OtherChannel:
    """Un canal que la cuenta modera. Solo lo entrega `ModeratedChannels.open`."""

    def __init__(self, bot: Bot, channel: ModeratedChannel) -> None:
        self._bot = bot
        self.channel = channel
        self.repo = OtherChannelRepository(
            bot.database, bot.context.account_id, channel.channel_id
        )
        self._followers = _Remembered(_FOLLOWERS_SECONDS, self._fetch_followers)
        self._people = _Remembered(_PEOPLE_SECONDS, self._load_people)

    # ── Comunidad ──────────────────────────────────────────────────────────

    async def list_people(
        self, *, has_chat_history: bool | None = None, **filters: Any
    ) -> dict[str, Any]:
        """Con los mismos filtros, orden y páginas que la Comunidad propia."""
        people = await self._people.get()
        rows, total = people.cache.list_users_with_filters(
            **filters,
            is_wanted=None
            if has_chat_history is None
            else lambda user_id: (user_id in people.writers) == has_chat_history,
        )
        for row in rows:
            row["message_count"] = people.count_messages(row["user_id"])
            row["is_follow_known"] = people.is_follow_known(row)
        return {
            "users": rows,
            "total": total,
            "totals": {
                "followers": people.followers.total,
                "followers_read": len(people.followers.newest),
                "are_followers_complete": people.followers.is_complete,
                "writers": len(people.writers),
                "messages": people.count_messages(),
            },
        }

    async def get_chat_stats(self, limit: int) -> dict[str, Any]:
        """Cuánto se escribió y quiénes más, de todos los directos guardados."""
        people = await self._people.get()
        # Como en el canal propio, los que la cuenta marcó como bots no compiten.
        writers = [
            user | {"msg_count": people.count_messages(user["user_id"])}
            for user in people.users
            if user["user_id"] in people.writers and not user["is_bot"]
        ]
        writers.sort(key=lambda writer: writer["msg_count"], reverse=True)
        return {
            "total_messages": sum(writer["msg_count"] for writer in writers),
            "unique_users": len(writers),
            "followers_total": people.followers.total,
            "top": writers[:limit],
        }

    async def get_newest_followers(self, limit: int) -> list[dict[str, Any]]:
        people = await self._people.get()
        return [
            {
                **people.by_id[f.user_id],
                "followed_at": to_iso_str(f.followed_at),
            }
            for f in people.followers.newest[:limit]
        ]

    async def get_person(self, user_id: str) -> dict[str, Any] | None:
        """Lo que se sabe de alguien ahí. Si lo sigue, se le pregunta a Twitch."""
        people = await self._people.get()
        if user_id not in people.by_id:
            # Pudo escribir recién.
            self._people.forget()
            people = await self._people.get()
        person = people.by_id.get(user_id)
        if person is None or person["followed_at"] is None:
            # La lista tiene unos minutos y, en un canal grande, no están todos.
            found = await self._ask_followers(user=user_id, limit=1)
            if found.newest:
                person = people.describe(user_id, found.newest[0])
        if person is None:
            return None
        return {
            **person,
            "followed_at": to_iso_str(person["followed_at"]),
            "is_follow_known": True,
            "message_count": people.count_messages(user_id),
        }

    async def find_person(self, name: str) -> dict[str, Any] | None:
        """Por su usuario; si no hay nadie con ese, por su nombre o su apodo."""
        wanted = name.strip().lstrip("@").casefold()
        people = await self._people.get()
        for field_name in ("username", "display_name", "nickname"):
            for user in people.users:
                if (user[field_name] or "").casefold() == wanted:
                    return await self.get_person(user["user_id"])
        if not _LOGIN.fullmatch(wanted):
            return None
        async with twitch_errors():
            found = await self._bot.fetch_users(
                logins=[wanted], token_for=self._bot.broadcaster.user_id
            )
        return await self.get_person(found[0].id) if found else None

    def forget_people(self) -> None:
        self._people.forget()

    async def _load_people(self) -> _People:
        followers, writers, labels = await asyncio.gather(
            self._followers.get(), self.repo.get_writers(), self.repo.get_labels()
        )
        people = _People(
            followers,
            {writer["user_id"]: writer for writer in writers},
            UserMemoryCache(self.channel),
            labels,
        )
        following = {f.user_id: f for f in followers.newest}
        for user_id in following.keys() | people.writers.keys():
            people.by_id[user_id] = people.describe(user_id, following.get(user_id))
        people.cache.preload(people.users, people.users)
        return people

    # ── Seguidores ─────────────────────────────────────────────────────────

    async def _fetch_followers(self) -> Followers:
        return await self._ask_followers(limit=_MAX_FOLLOWERS)

    async def _ask_followers(
        self, *, limit: int, user: str | None = None, since: datetime | None = None
    ) -> Followers:
        """Del más nuevo al más antiguo, hasta `limit` o hasta quien siguió antes."""
        async with twitch_errors():
            channel = self._bot.create_partialuser(
                self.channel.channel_id, self.channel.login
            )
            found: ChannelFollowers = await channel.fetch_followers(
                user=user,
                first=min(limit, _MAX_PER_REQUEST),
                max_results=limit,
                token_for=self._bot.broadcaster.user_id,
            )
            newest: list[Follower] = []
            async for item in found.followers:
                if since is not None and item.followed_at < since:
                    break
                login = item.user.name or item.user.id
                newest.append(
                    Follower(
                        item.user.id,
                        login,
                        item.user.display_name or login,
                        item.followed_at,
                    )
                )
        # El total de Twitch cuenta también cuentas que ya no existen: no sirve para
        # saber si faltan. Y sin permiso entrega solo el total.
        is_complete = len(newest) < limit and (bool(newest) or not found.total)
        return Followers(found.total, newest, is_complete)

    # ── Analíticas: con los nombres de `AnalyticsRepository` ───────────────

    async def get_chat_activity(self, **options: Any) -> list[dict[str, Any]]:
        return await self.repo.get_chat_activity(**options)

    async def get_top_chatters(
        self, *, since: datetime | None = None, **options: Any
    ) -> list[dict[str, Any]]:
        """Siempre de un directo: `since` es solo del canal propio."""
        return await self.repo.get_top_chatters(**options)

    async def get_session_messages(self, **options: Any) -> dict[str, Any]:
        return await self.repo.get_session_messages(**options)

    async def get_viewer_timeline(self, stream_id: str) -> list[dict[str, Any]]:
        return await self.repo.get_viewer_timeline(stream_id)

    async def get_session_follower_events(self, stream_id: str) -> dict[str, Any]:
        """Quienes empezaron a seguir en ese directo y siguen hoy.

        Quien dejó de seguir no se puede saber: Twitch no lo dice.
        """
        overview = await self.repo.get_overview(stream_id)
        if overview is None:
            return {"events": [], "new_count": 0, "lost_count": None}
        until = overview["seen_until"] + timedelta(minutes=1)
        found, labels = await asyncio.gather(
            self._ask_followers(limit=_MAX_FOLLOWERS, since=overview["started_at"]),
            self.repo.get_labels(),
        )
        events = [
            {
                "user_id": f.user_id,
                "username": f.username,
                "display_name": f.display_name,
                "nickname": labels.get(f.user_id, {}).get("nickname"),
                "event_kind": "follow",
                "timestamp": f.followed_at,
            }
            for f in found.newest
            if f.followed_at <= until
        ]
        # Si se llegó al tope, hay más: el número sería falso.
        is_complete = len(found.newest) < _MAX_FOLLOWERS
        return {
            "events": events,
            "new_count": len(events) if is_complete else None,
            "lost_count": None,
        }
