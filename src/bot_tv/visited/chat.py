"""El canal ajeno que una cuenta tiene abierto: uno a la vez."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import re
import time
from collections import deque
from collections.abc import AsyncGenerator, Awaitable, Callable, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from typing import TYPE_CHECKING
from uuid import UUID

import twitchio

from bot_tv.audit import Action, Actor, AuditEvent, Outcome
from bot_tv.auth import AccountRole, SessionExpiredError
from bot_tv.auth.scopes import CHATTERS_SCOPE, MODERATED_SCOPE
from bot_tv.database.repositories.visited_repo import (
    VisitedChannel,
    VisitedMessage,
    VisitedRepository,
    VisitedStream,
)
from bot_tv.events import (
    Visit,
    VisitedClearEvent,
    VisitedDeleteEvent,
    VisitedMessageEvent,
    VisitRole,
    VisitState,
    VisitStatusEvent,
)
from bot_tv.utils.colors import get_chatter_rgb
from bot_tv.visited.client import VisitClient, VisitHandlers
from bot_tv.visited.errors import (
    CLOSED_CHANNEL_MSG,
    NO_ACCOUNT_MSG,
    NO_CHATTERS_SCOPE_MSG,
    NO_MODERATED_SCOPE_MSG,
    NOT_MODERATOR_MSG,
    NOT_OPEN_MSG,
    OWN_CHANNEL_MSG,
    SESSION_EXPIRED_MSG,
    TOO_MANY_FAVORITES_MSG,
    UNKNOWN_CHANNEL_MSG,
    VisitError,
    twitch_errors,
)
from bot_tv.visited.history import VisitHistory
from bot_tv.visited.pictures import PictureFinder
from bot_tv.visited.role import read_role, role_from_badges

if TYPE_CHECKING:
    import asyncpg

    from bot_tv.audit import AuditLog
    from bot_tv.config import ServerSettings
    from bot_tv.database import TokenRepository
    from bot_tv.event_bus import EventBus

LOGGER = logging.getLogger(__name__)

# Lo que ve quien recarga la página. No es el historial.
_MAX_RECENT = 200
# Lo que Twitch entrega de una vez.
_MAX_PER_REQUEST = 100
# Los que se muestran en la lista.
_MAX_MODERATED = 80
# Una sola pregunta: en un canal grande no se muestran todos.
_MAX_CHATTERS = 1000
# Los nombres de Twitch. Otra cosa no hace falta preguntarla.
_LOGIN = re.compile(r"[a-z0-9_]{1,25}")
_PURGE_SECONDS = 1
_PURGE_REASON = "Purga rápida de mensajes"
# Cada minuto se mira si transmite, y con cuánta gente: a los pocos segundos de que
# empieza, para que ninguno quede sin su muestra.
_STREAM_CHECK_SECONDS = 60.0
_SECONDS_INTO_MINUTE = 5.0
_STREAM_CHECK_TIMEOUT = 20.0
# Twitch avisa cuándo termina. Que falte en su lista no lo dice: a veces omite uno en
# curso, y uno que recién empieza tarda en aparecer.
_MISSES_TO_END = 2
_MISSES_TO_BEGIN = 5
# Cada cuánto se mira si modera: puede cambiar con el canal ya abierto.
_ROLE_CHECK_SECONDS = 5 * 60.0
_FIRST_RETRY_SECONDS = 5.0
_MAX_RETRY_SECONDS = 120.0


@dataclass(frozen=True, slots=True)
class ChannelStatus:
    """Un canal de la lista, y si está transmitiendo."""

    channel_id: str
    login: str
    display_name: str
    role: VisitRole
    last_visited_at: datetime | None
    viewers: int | None


@dataclass(frozen=True, slots=True)
class ChannelLists:
    """Los canales que se pueden abrir con un toque. Uno puede estar en varias."""

    favorites: list[ChannelStatus]
    moderated: list[ChannelStatus]
    recent: list[ChannelStatus]
    # Por qué no se sabe dónde modera. Sin esto, una lista vacía diría que en ninguno.
    moderated_problem: str | None = None


@dataclass(frozen=True, slots=True)
class Chatter:
    """Alguien que está en el chat, aunque no haya escrito."""

    user_id: str
    username: str
    display_name: str


class VisitedChat:
    """Entra a otro canal con la cuenta del streamer o, si no hay, con la del bot."""

    def __init__(
        self,
        account_id: UUID,
        database: asyncpg.Pool,
        settings: ServerSettings,
        audit: AuditLog,
        tokens: TokenRepository,
        event_bus: EventBus,
    ) -> None:
        self.repo = VisitedRepository(database)
        self.pictures = PictureFinder(self._fetch_pictures)
        self._account_id = account_id
        self._settings = settings
        self._audit = audit
        self._tokens = tokens
        self._event_bus = event_bus
        self._client: VisitClient | None = None
        self._history: VisitHistory | None = None
        self._is_saving = False
        self._watch: asyncio.Task[None] | None = None
        # El directo en curso del canal abierto. Fuera de directo no se guarda nada.
        self._stream: VisitedStream | None = None
        # El que Twitch avisó que terminó: en su lista sigue un par de minutos más.
        self._ended_stream_id: str | None = None
        self._misses_left = _MISSES_TO_END
        self._saving_since: datetime | None = None
        self._role_checked_at = 0.0
        self._stream_watch: asyncio.Task[None] | None = None
        self._leaving: asyncio.Task[None] | None = None
        # Abrir, salir y cerrar: de a uno.
        self._lock = asyncio.Lock()
        self._is_closed = False
        self.visit: Visit | None = None
        self.state = VisitState.CLOSED
        self.recent: deque[VisitedMessageEvent] = deque(maxlen=_MAX_RECENT)

    # ── Entrar y salir ─────────────────────────────────────────────────────

    async def _get_client(self) -> VisitClient:
        if self._is_closed:
            raise VisitError(NOT_OPEN_MSG)
        if self._client is not None:
            return self._client
        app = self._settings.twitch_app
        credentials = None
        try:
            for role in (AccountRole.BROADCASTER, AccountRole.BOT):
                credentials = await self._tokens.get_credentials(self._account_id, role)
                if credentials is not None:
                    break
            if app is None or credentials is None:
                raise VisitError(NO_ACCOUNT_MSG)
            handlers = VisitHandlers(
                self._on_message,
                self._on_deleted,
                self._on_cleared,
                self._on_online,
                self._on_offline,
            )
            client = VisitClient(
                app, credentials, self._tokens, self._account_id, handlers
            )
            try:
                await client.open()
            except BaseException:
                with contextlib.suppress(Exception):
                    await client.close()
                raise
        except SessionExpiredError:
            raise VisitError(SESSION_EXPIRED_MSG) from None
        self._client = client
        return client

    async def open(self, name: str, actor: Actor) -> Visit:
        """Entra a un canal, y sale del que estuviera abierto."""
        async with self._lock:
            login = name.strip().lstrip("@").lower()
            try:
                visit = await self._enter(login)
            except VisitError as e:
                self._note(actor, login, Outcome.REFUSED, reason=str(e))
                raise
            self._note(actor, visit.login, Outcome.DONE, visit_role=visit.role)
            return visit

    def _note(
        self, actor: Actor, login: str, outcome: Outcome, **detail: str | None
    ) -> None:
        self._audit.enqueue(
            AuditEvent(actor, Action.VISIT_CHANNEL, outcome, login, detail)
        )

    async def _enter(self, login: str) -> Visit:
        async with twitch_errors():
            client = await self._get_client()
            me = client.account
            user = await _find_user(client, login)
            if user is None:
                raise VisitError(UNKNOWN_CHANNEL_MSG)
            if user.id == me.user_id and me.role is AccountRole.BROADCASTER:
                raise VisitError(OWN_CHANNEL_MSG)
            await self._exit()
            # Con otra conexión: los eventos del anterior no pueden seguir llegando.
            client = await self._get_client()
            visit = Visit(
                channel_id=user.id,
                login=login,
                display_name=user.display_name or login,
                picture=user.profile_image.url if user.profile_image else None,
                role=await self._find_role(client, user.id, login),
                as_id=me.user_id,
                as_login=me.username,
            )
            await self._start_listening(client, visit)
        self._watch = asyncio.create_task(self._keep_open(client))
        self._stream_watch = asyncio.create_task(self._watch_stream())
        await self._set_state(VisitState.OPEN, with_messages=True)
        return visit

    async def _find_role(
        self, client: VisitClient, channel_id: str, login: str
    ) -> VisitRole:
        role = VisitRole.NONE
        if client.token:
            role = await read_role(client.token, client.account.username, login)
        if role is VisitRole.NONE and MODERATED_SCOPE in client.account.scopes:
            # Si el chat antiguo no contestó, la lista de donde modera también lo dice.
            with contextlib.suppress(twitchio.HTTPException):
                moderated = await self._fetch_moderated(client)
                if any(channel.id == channel_id for channel in moderated):
                    return VisitRole.MODERATOR
        return role

    async def _start_listening(self, client: VisitClient, visit: Visit) -> None:
        preferences = await self.repo.get_preferences(self._account_id)
        self._is_saving, self._saving_since = preferences.is_saving, None
        self._role_checked_at = time.monotonic()
        # Antes de pedirlos: los mensajes pueden llegar mientras se piden los demás.
        self._history = VisitHistory(self.repo, self._account_id, visit)
        self.visit = visit
        try:
            await client.listen_to(visit.channel_id)
            await self.repo.save_channel(self._account_id, visit)
        except BaseException as e:
            self._history.drop(None)
            await self._exit()
            if isinstance(e, twitchio.HTTPException) and e.status in (400, 403):
                # La cuenta está baneada ahí.
                raise VisitError(CLOSED_CHANNEL_MSG) from None
            raise

    async def leave(self) -> None:
        async with self._lock:
            await self._exit()

    async def close(self, *, for_good: bool = False) -> None:
        """Sale, y deja la cuenta de Twitch: pudo cambiar, o nadie la está usando.

        Con `for_good`, después nadie vuelve a entrar.
        """
        self._is_closed = self._is_closed or for_good
        async with self._lock:
            await self._exit()
            await self._drop_client()

    async def _exit(self) -> None:
        for task in filter(None, (self._watch, self._stream_watch)):
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        self._watch = self._stream_watch = None
        self._stream = self._ended_stream_id = None
        if self.visit is None:
            return
        await self._drop_client()
        self.visit = None
        self.recent.clear()
        if self._history is not None:
            await self._history.close()
            self._history = None
        await self._set_state(VisitState.CLOSED)

    async def _drop_client(self) -> None:
        client, self._client = self._client, None
        if client is not None:
            with contextlib.suppress(Exception):
                await client.close()

    def describe(self) -> VisitStatusEvent:
        """Lo que hay abierto, con sus mensajes, para una pantalla que recién llega."""
        return VisitStatusEvent(self.state, self.visit, list(self.recent))

    async def _set_state(
        self, state: VisitState, *, with_messages: bool = False
    ) -> None:
        self.state = state
        event = self.describe()
        if not with_messages:
            event = replace(event, messages=None)
        await self._emit(event)

    async def _emit(self, event: object) -> None:
        # Sin historial: lo que se ve al volver es `recent`, sin lo que se borró.
        await self._event_bus.emit(event, keep=False)

    async def _keep_open(self, client: VisitClient) -> None:
        """Si Twitch deja de enviar el chat, vuelve a pedirlo hasta salir del canal."""
        delay = _FIRST_RETRY_SECONDS
        while True:
            await client.events.wait_until_lost()
            # Pudo terminar sin que llegara el aviso: se vuelve a preguntar.
            self._stream = None
            await self._set_state(VisitState.RECONNECTING)
            while True:
                visit = self.visit
                if visit is None:
                    return
                try:
                    async with self._lock:
                        await self._drop_client()
                        client = await self._get_client()
                        await client.listen_to(visit.channel_id)
                    break
                except VisitError as e:
                    if e.is_refused:  # falta la cuenta: esperar no lo arregla
                        # En otra tarea: salir cancela esta.
                        self._leaving = asyncio.create_task(self.leave())
                        return
                    reason = str(e)
                except Exception as e:
                    reason = type(e).__name__
                LOGGER.warning(
                    "Sin el chat de otro canal: %s. Se reintentará en %.0f s.",
                    reason,
                    delay,
                )
                await asyncio.sleep(delay)
                delay = min(delay * 2, _MAX_RETRY_SECONDS)
            delay = _FIRST_RETRY_SECONDS
            await self._set_state(VisitState.OPEN)

    # ── El directo ─────────────────────────────────────────────────────────

    @property
    def _can_save(self) -> bool:
        """Solo lo que lee la cuenta del streamer: la del bot no guarda nada."""
        return (
            self._is_saving
            and self._client is not None
            and self._client.account.role is AccountRole.BROADCASTER
        )

    async def _watch_stream(self) -> None:
        while True:
            try:
                await self._check_stream()
            except Exception as e:
                LOGGER.warning("Sin el directo de otro canal: %s", type(e).__name__)
            into_minute = time.time() % _STREAM_CHECK_SECONDS
            await asyncio.sleep(
                _STREAM_CHECK_SECONDS + _SECONDS_INTO_MINUTE - into_minute
            )

    async def _check_stream(self) -> None:
        """Una muestra por minuto. Si Twitch no contesta, ese minuto queda sin dato."""
        visit, client = self.visit, self._client
        if visit is None or client is None or self.state is not VisitState.OPEN:
            return
        async with asyncio.timeout(_STREAM_CHECK_TIMEOUT):
            found = client.fetch_streams(
                user_ids=[visit.channel_id], token_for=client.account.user_id
            )
            live = [stream async for stream in found]
            with contextlib.suppress(twitchio.HTTPException):
                await self._look_for_role(client, visit)
        visit = self.visit if self.visit and self._client is client else None
        if visit is None:
            return
        if not live:
            self._misses_left -= 1
            if self._misses_left <= 0:
                self._stream = None
            return
        if live[0].id == self._ended_stream_id:
            return
        self._misses_left = _MISSES_TO_END
        stream = VisitedStream(
            live[0].id,
            live[0].title or "",
            live[0].game_name or "",
            live[0].started_at,
        )
        self._follow_stream(stream)
        if self._can_save and visit.role is VisitRole.MODERATOR:
            await self.repo.save_sample(
                self._account_id, visit, stream, live[0].viewer_count
            )

    def _follow_stream(self, stream: VisitedStream) -> None:
        is_new = self._stream is None or self._stream.stream_id != stream.stream_id
        self._stream = stream
        if not is_new:
            return
        # Twitch avisa tarde: lo escrito desde que empezó también es del directo. Lo
        # que se escribió con el guardado apagado, no.
        since = max(stream.started_at, self._saving_since or stream.started_at)
        for event in self.recent:
            if datetime.fromisoformat(event.timestamp) >= since:
                self._save(event)

    async def _on_online(self, stream_id: str, started_at: datetime) -> None:
        if stream_id == self._ended_stream_id:
            self._ended_stream_id = None  # fue solo un corte
        self._misses_left = _MISSES_TO_BEGIN
        if self.visit is not None:
            self._follow_stream(VisitedStream(stream_id, "", "", started_at))

    async def _on_offline(self) -> None:
        if self._stream is not None:
            self._ended_stream_id = self._stream.stream_id
            self._stream = None

    async def _look_for_role(self, client: VisitClient, visit: Visit) -> None:
        """Lo pudieron nombrar moderador, o dejar de serlo, con el canal ya abierto."""
        is_recent = time.monotonic() - self._role_checked_at < _ROLE_CHECK_SECONDS
        if is_recent or MODERATED_SCOPE not in client.account.scopes:
            return
        self._role_checked_at = time.monotonic()
        moderated = await self._fetch_moderated(client)
        is_moderator = any(channel.id == visit.channel_id for channel in moderated)
        if (
            is_moderator is (visit.role is VisitRole.MODERATOR)
            or self.visit is not visit
        ):
            return
        role = VisitRole.MODERATOR if is_moderator else VisitRole.NONE
        self.visit = replace(visit, role=role)
        await self._set_state(self.state)

    def _save(self, event: VisitedMessageEvent) -> None:
        if self._history is None or self._stream is None or not self._can_save:
            return
        self._history.add(
            VisitedMessage(
                UUID(event.id),
                event.user_id,
                event.username,
                event.display_name,
                event.text,
                datetime.fromisoformat(event.timestamp),
                # Para Twitch, el dueño también es moderador.
                is_moderator=event.is_moderator and not event.is_broadcaster,
                is_vip=event.is_vip,
                is_subscriber=event.is_subscriber,
            )
        )

    # ── Lo que pasa en el canal ────────────────────────────────────────────

    async def _on_message(self, payload: twitchio.ChatMessage) -> None:
        visit, chatter = self.visit, payload.chatter
        if visit is None:
            return
        username = chatter.name or chatter.id
        now = payload.timestamp or datetime.now(UTC)
        color = get_chatter_rgb(chatter.color.hex if chatter.color else None, username)
        event = VisitedMessageEvent(
            channel_id=visit.channel_id,
            id=payload.id,
            timestamp=now.isoformat(),
            user_id=chatter.id,
            username=username,
            display_name=chatter.display_name or username,
            color_rgb=color,
            text=payload.text,
            is_broadcaster=chatter.id == visit.channel_id,
            is_moderator=chatter.moderator,
            is_vip=chatter.vip,
            # Quien se suscribió primero lleva otra insignia, y también lo es.
            is_subscriber=chatter.subscriber
            or any(badge.set_id == "founder" for badge in payload.badges),
            emotes=[
                {"id": part.emote.id, "text": part.text}
                for part in payload.fragments
                if part.type == "emote" and part.emote
            ],
        )
        # Primero guardarlo, sin esperar nada entretanto: si se borra enseguida, el
        # aviso de Twitch tiene que encontrarlo.
        self.recent.append(event)
        self._save(event)
        await self._emit(event)
        # Entretanto se pudo abrir otro canal, donde el rol es otro.
        is_here = self.visit is not None and self.visit.channel_id == visit.channel_id
        if is_here and chatter.id == visit.as_id:
            await self._update_role([badge.set_id for badge in payload.badges])

    async def _update_role(self, badges: Sequence[str]) -> None:
        """Al escribir, Twitch confirma el rol: pudo cambiar desde que se entró."""
        role = role_from_badges(badges)
        if self.visit is not None and role is not self.visit.role:
            self.visit = replace(self.visit, role=role)
            await self._set_state(self.state)

    async def _on_deleted(self, message_id: str) -> None:
        if self.visit is None:
            return
        # Los de este canal: mientras se avisa a las pantallas se pudo abrir otro.
        channel_id, history = self.visit.channel_id, self._history
        self._forget_recent(lambda event: event.id == message_id)
        await self._emit(VisitedDeleteEvent(channel_id, message_id))
        if history is not None:
            await history.delete(UUID(message_id))

    async def _on_cleared(self, user_id: str | None) -> None:
        if self.visit is None:
            return
        channel_id, history = self.visit.channel_id, self._history
        self._forget_recent(lambda event: user_id in (None, event.user_id))
        await self._emit(VisitedClearEvent(channel_id, user_id))
        if history is not None:
            await history.clear(user_id)

    async def forget_person(self, user_id: str) -> None:
        """Pidió no quedar: tampoco en lo que muestra una pantalla al volver."""
        if self.visit is None:
            return
        self._forget_recent(lambda event: event.user_id == user_id)
        await self._emit(VisitedClearEvent(self.visit.channel_id, user_id))

    def _forget_recent(self, is_gone: Callable[[VisitedMessageEvent], bool]) -> None:
        kept = [event for event in self.recent if not is_gone(event)]
        self.recent.clear()
        self.recent.extend(kept)

    @contextlib.asynccontextmanager
    async def paused(self) -> AsyncGenerator[None]:
        """No guarda nada entretanto."""
        history = self._history
        async with history.paused() if history else contextlib.nullcontext():
            yield

    async def reload_preferences(self) -> None:
        was_saving = self._is_saving
        self._is_saving = (await self.repo.get_preferences(self._account_id)).is_saving
        if self._is_saving and not was_saving:
            self._saving_since = datetime.now(UTC)
        if not self._is_saving and self._history is not None:
            self._history.drop(None)

    async def flush(self) -> None:
        if self._history is not None:
            await self._history.flush()

    # ── Lo que se hace en el canal ─────────────────────────────────────────

    def require_open(self, channel_id: str) -> tuple[Visit, VisitClient]:
        """El abierto, con su conexión: para lo que se hace en Twitch."""
        visit = self.require_visit(channel_id)
        if self._client is None:
            raise VisitError(NOT_OPEN_MSG)
        return visit, self._client

    def require_visit(self, channel_id: str) -> Visit:
        """El que la persona está viendo. En otra pestaña pudo abrir otro."""
        if self.visit is None or self.visit.channel_id != channel_id:
            raise VisitError(NOT_OPEN_MSG)
        return self.visit

    async def send(self, channel_id: str, message: str, actor: Actor) -> None:
        """Escribe. En el registro queda cuánto, no el texto."""
        visit, client = self.require_open(channel_id)
        outcome, detail = Outcome.DONE, {}
        try:
            async with twitch_errors():
                channel = client.create_partialuser(visit.channel_id, visit.login)
                await channel.send_message(
                    message, sender=visit.as_id, token_for=visit.as_id
                )
        except VisitError as e:
            outcome = Outcome.REFUSED if e.is_refused else Outcome.FAILED
            detail = {"reason": str(e)}
            raise
        finally:
            self._audit.enqueue(
                AuditEvent(
                    actor,
                    Action.SEND_MESSAGE,
                    outcome,
                    target=visit.login,
                    detail={"as": visit.as_login, "characters": len(message), **detail},
                )
            )

    async def get_chatters(self, channel_id: str) -> tuple[int, list[Chatter]]:
        """Cuántos hay en el chat, y quiénes. Solo siendo moderador."""
        visit, client = self.require_open(channel_id)
        if visit.role is not VisitRole.MODERATOR:
            raise VisitError(NOT_MODERATOR_MSG)
        if CHATTERS_SCOPE not in client.account.scopes:
            raise VisitError(NO_CHATTERS_SCOPE_MSG)
        async with twitch_errors():
            channel = client.create_partialuser(visit.channel_id, visit.login)
            found = await channel.fetch_chatters(
                moderator=visit.as_id, first=_MAX_CHATTERS, max_results=_MAX_CHATTERS
            )
            people = [
                Chatter(
                    user.id, name := user.name or user.id, user.display_name or name
                )
                async for user in found.users
            ]
        return found.total, people

    async def ban(
        self, channel_id: str, user_id: str, reason: str | None, actor: Actor
    ) -> None:
        async def work(channel: twitchio.PartialUser, me: str) -> object:
            return await channel.ban_user(moderator=me, user=user_id, reason=reason)

        await self._moderate(channel_id, Action.BAN, user_id, work, actor)

    async def purge(self, channel_id: str, user_id: str, actor: Actor) -> None:
        async def work(channel: twitchio.PartialUser, me: str) -> object:
            return await channel.timeout_user(
                moderator=me,
                user=user_id,
                duration=_PURGE_SECONDS,
                reason=_PURGE_REASON,
            )

        await self._moderate(channel_id, Action.PURGE, user_id, work, actor)

    async def delete_message(
        self, channel_id: str, message_id: str, actor: Actor
    ) -> None:
        async def work(channel: twitchio.PartialUser, me: str) -> object:
            return await channel.delete_chat_messages(
                moderator=me, message_id=message_id
            )

        author = next((e.user_id for e in self.recent if e.id == message_id), None)
        await self._moderate(channel_id, Action.DELETE_MESSAGE, author, work, actor)

    async def _moderate(
        self,
        channel_id: str,
        action: Action,
        user_id: str | None,
        work: Callable[[twitchio.PartialUser, str], Awaitable[object]],
        actor: Actor,
    ) -> None:
        """Solo siendo moderador. Lo comprueba la app, y también Twitch."""
        visit, client = self.require_open(channel_id)
        name = next((e.username for e in self.recent if e.user_id == user_id), user_id)
        async with self._audit.action(
            actor,
            action,
            target=name,
            detail={"user_id": user_id, "channel": visit.login, "as": visit.as_login},
        ) as step:
            try:
                if visit.role is not VisitRole.MODERATOR:
                    raise VisitError(NOT_MODERATOR_MSG)
                async with twitch_errors():
                    channel = client.create_partialuser(visit.channel_id, visit.login)
                    await work(channel, visit.as_id)
            except VisitError as e:
                (step.refuse if e.is_refused else step.fail)(str(e))
                raise

    # ── Las listas ─────────────────────────────────────────────────────────

    async def _fetch_pictures(self, user_ids: Sequence[str]) -> dict[str, str]:
        async with self._lock, twitch_errors():
            client = await self._get_client()
            users = await client.fetch_users(
                ids=[*user_ids], token_for=client.account.user_id
            )
        return {u.id: u.profile_image.url for u in users if u.profile_image}

    async def add_favorite(self, channel_id: str) -> str:
        """Lo busca en Twitch, para guardar su nombre de hoy. Devuelve su usuario."""
        async with self._lock, twitch_errors():
            client = await self._get_client()
            found = await client.fetch_users(
                ids=[channel_id], token_for=client.account.user_id
            )
        if not found:
            raise VisitError(UNKNOWN_CHANNEL_MSG)
        login = found[0].name or channel_id
        name = found[0].display_name or login
        if not await self.repo.add_favorite(self._account_id, channel_id, login, name):
            raise VisitError(TOO_MANY_FAVORITES_MSG)
        return login

    async def get_channels(self) -> ChannelLists:
        """Los favoritos, donde modera la cuenta y los últimos que abrió."""
        recent = await self.repo.get_recent(self._account_id)
        favorites = await self.repo.get_favorites(self._account_id)
        moderated: list[twitchio.PartialUser] = []
        viewers: dict[str, int] = {}
        problem: str | None = None
        try:
            async with self._lock, twitch_errors():
                client = await self._get_client()
                if MODERATED_SCOPE in client.account.scopes:
                    # Con los demás, caben en una sola pregunta.
                    moderated = (await self._fetch_moderated(client))[:_MAX_MODERATED]
                else:
                    problem = NO_MODERATED_SCOPE_MSG
                ids = [
                    *{channel.channel_id for channel in (*recent, *favorites)}
                    | {user.id for user in moderated}
                ]
                for start in range(0, len(ids), _MAX_PER_REQUEST):
                    streams = client.fetch_streams(
                        user_ids=[*ids[start : start + _MAX_PER_REQUEST]],
                        token_for=client.account.user_id,
                        first=_MAX_PER_REQUEST,
                    )
                    viewers |= {s.user.id: s.viewer_count async for s in streams}
        except VisitError as e:
            # Sin Twitch, la lista guardada igual sirve para volver a entrar.
            LOGGER.info("Lista de canales sin su estado: %s", e)
            problem = str(e)
        known = {channel.channel_id: channel for channel in (*favorites, *recent)}
        mine = [
            ChannelStatus(
                user.id,
                user.name or user.id,
                user.display_name or user.name or user.id,
                VisitRole.MODERATOR,
                known[user.id].last_visited_at if user.id in known else None,
                viewers.get(user.id),
            )
            for user in moderated
        ]
        # Twitch dice dónde se modera hoy; lo guardado es de la última visita.
        moderating = {status.channel_id: status for status in mine}
        return ChannelLists(
            favorites=[
                moderating.get(c.channel_id) or _to_status(c, viewers)
                for c in favorites
            ],
            moderated=mine,
            recent=[
                _to_status(c, viewers) for c in recent if c.channel_id not in moderating
            ],
            moderated_problem=problem,
        )

    async def _fetch_moderated(self, client: VisitClient) -> list[twitchio.PartialUser]:
        me = client.account.user_id
        pages = client.create_partialuser(me).fetch_moderated_channels(
            first=_MAX_PER_REQUEST
        )
        found = [user async for user in pages]
        # El propio tiene su lugar aparte.
        return [user for user in found if user.id != me]

    # ── Personas ───────────────────────────────────────────────────────────

    async def find_person(self, login: str) -> tuple[str, str] | None:
        """Id y nombre de alguien de Twitch, por su usuario."""
        async with self._lock, twitch_errors():
            user = await _find_user(await self._get_client(), login)
        return (user.id, user.display_name or login) if user else None

    async def get_names(self, user_ids: Sequence[str]) -> dict[str, str]:
        """Cómo se llaman hoy. Sin Twitch, nada: se muestran por su número."""
        if not user_ids:
            return {}
        try:
            async with self._lock, twitch_errors():
                client = await self._get_client()
                users = await client.fetch_users(
                    ids=list(user_ids), token_for=client.account.user_id
                )
        except VisitError:
            return {}
        return {user.id: user.display_name or user.name or user.id for user in users}


async def _find_user(client: VisitClient, login: str) -> twitchio.User | None:
    if not _LOGIN.fullmatch(login):
        return None
    return await client.fetch_user(login=login, token_for=client.account.user_id)


def _to_status(channel: VisitedChannel, viewers: dict[str, int]) -> ChannelStatus:
    is_known = channel.role in set(VisitRole)
    return ChannelStatus(
        channel.channel_id,
        channel.login,
        channel.display_name,
        VisitRole(channel.role) if is_known else VisitRole.NONE,
        channel.last_visited_at,
        viewers.get(channel.channel_id),
    )
