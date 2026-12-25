from __future__ import annotations

import asyncio
import contextlib
import datetime
import logging
import re
import time
from collections.abc import AsyncGenerator
from dataclasses import dataclass, field
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING, Final

from google.antigravity import Agent, LocalAgentConfig
from google.antigravity.policy import allow, deny_all
from google.antigravity.types import (
    CapabilitiesConfig,
    ChatResponse,
    CustomSystemInstructions,
)

from bot_tv.agent.models import AVAILABLE_MODELS, DEFAULT_MODEL
from bot_tv.agent.prompts import SYSTEM_INSTRUCTIONS
from bot_tv.agent.rate_limiter import RateLimiter, RateLimitStatus
from bot_tv.agent.tools import AskedChannel, build_agent_tools
from bot_tv.agent.tools._helpers import sanitize_untrusted_text
from bot_tv.audit import Actor, Outcome
from bot_tv.database.repositories.account_secret_repo import (
    AccountSecretName,
    AccountSecretRepository,
)

if TYPE_CHECKING:
    from bot_tv.bot import Bot
    from bot_tv.visited import ModeratedChannel, OtherChannel

LOGGER = logging.getLogger(__name__)

_MAX_HISTORY_TURNS: Final[int] = 50
# Límite de turnos de conversación en memoria incluidos como contexto al
# inicializar una sesión del agente (0 = usar hasta _MAX_HISTORY_TURNS).
# Este parámetro se configura directamente aquí en código (sin persistencia en BD).
AGENT_CONTEXT_LIMIT: Final[int] = 0
_DEFAULT_RETRY_AFTER_SECONDS: Final[float] = 30.0
_RATE_LIMIT_INDICATORS: Final[tuple[str, ...]] = (
    "429",
    "503",
    "500",
    "502",
    "504",
    "quota",
    "rate_limit",
    "exhausted",
    "resourceexhausted",
    "high demand",
    "overloaded",
    "unavailable",
)
_RETRY_ATTRS: Final[tuple[str, ...]] = ("retry_after", "retry_delay")
NO_KEY_MSG: Final[str] = (
    "Falta tu clave de Gemini. Agrégala en Configuración, en la sección Agente."
)


def is_rate_limit_error(e: Exception) -> tuple[bool, float | None]:
    """Determina si un error es debido a Rate Limit (HTTP 429 / Quota / 503 High Demand)
    y extrae el tiempo de espera (Retry-After) si está disponible.
    """
    curr: BaseException | None = e
    while curr is not None:
        msg = str(curr).lower()
        class_name = curr.__class__.__name__.lower()

        if any(
            indicator in msg or indicator in class_name
            for indicator in _RATE_LIMIT_INDICATORS
        ):
            for attr in _RETRY_ATTRS:
                val = getattr(curr, attr, None)
                if val is not None:
                    try:
                        return True, float(val)
                    except ValueError, TypeError:
                        LOGGER.debug("Valor inválido en atributo %s=%r", attr, val)

            headers = getattr(curr, "headers", None)
            if isinstance(headers, dict):
                for k, v in headers.items():
                    if str(k).lower() == "retry-after":
                        try:
                            return True, float(v)
                        except ValueError, TypeError:
                            LOGGER.debug(
                                "Cabecera retry-after inválida: %r",
                                v,
                            )

            match = re.search(r"retry(?:\s+after)?\s*(\d+(?:\.\d+)?)", msg)
            if match:
                return True, float(match.group(1))

            return True, None

        curr = curr.__cause__ or curr.__context__

    return False, None


@dataclass(frozen=True, slots=True)
class AgentAnswer:
    """Lo que se le muestra a quien preguntó, quién respondió y cómo terminó."""

    text: str
    model: str
    outcome: Outcome = Outcome.DONE
    # El otro canal que se consultó para responder.
    channel: ModeratedChannel | None = None
    # Entretanto se limpió la conversación: no queda en ninguna parte.
    is_forgotten: bool = False


@dataclass(frozen=True, slots=True)
class _Turn:
    """Una pregunta y su respuesta, que las siguientes reciben como contexto."""

    question: str
    response: str
    read_other: bool


@dataclass(frozen=True, slots=True)
class _Setup:
    """Con qué se abre el programa del agente. Con otra cosa, hay que abrir otro."""

    model: str
    instructions: str
    key: str = field(repr=False)


class _Program:
    """El programa de la librería, abierto para una sola pregunta.

    Trae una herramienta propia para programar tareas que la configuración no apaga. Un
    texto del chat podría pedirle usarla para actuar después, sin que nadie pregunte:
    cerrado al responder, no queda nada que se despierte.
    """

    def __init__(self, agent: Agent, folder: TemporaryDirectory[str]) -> None:
        self.agent = agent
        self._folder = folder

    async def close(self) -> None:
        try:
            await self.agent.__aexit__(None, None, None)
        except Exception as e:
            LOGGER.warning("Error al cerrar el agente: %s", type(e).__name__)
        # Lo que guardó de la conversación.
        await asyncio.to_thread(self._folder.cleanup)


class TalkAgent:
    """Responde con Gemini, cuidando sus límites y recordando la conversación."""

    def __init__(self, bot: Bot, model: str = DEFAULT_MODEL) -> None:
        if model not in AVAILABLE_MODELS or not AVAILABLE_MODELS[model].enabled:
            model = DEFAULT_MODEL

        self.bot = bot
        self.current_model = model
        self.context_limit: int = min(max(0, AGENT_CONTEXT_LIMIT), _MAX_HISTORY_TURNS)
        self._history: list[_Turn] = []
        self._chat_lock = asyncio.Lock()
        self.rate_limiter = RateLimiter()
        self._secrets = AccountSecretRepository(bot.database)
        # Quién hizo la pregunta en curso. Cambia solo dentro de `_chat_lock`.
        self._asker: Actor | None = None
        self._asked = AskedChannel(bot)
        self.tools = build_agent_tools(bot, self._get_asker, self._asked)

        # Abrirlo toma un par de segundos: el de la próxima pregunta espera listo.
        self._next: tuple[_Setup, asyncio.Task[_Program]] | None = None
        self._is_closed = False

    async def initialize(self) -> None:
        """Carga el modelo activo y el consumo histórico."""
        saved_model = await self.bot.settings_repo.get_agent_model()
        if saved_model in AVAILABLE_MODELS and AVAILABLE_MODELS[saved_model].enabled:
            self.current_model = saved_model

        history = await self.bot.settings_repo.get_api_consumption_history()
        self.rate_limiter.load_history(history)
        LOGGER.info(
            "TalkAgent inicializado. Modelo: %s | Límite contexto: %s | Consumos: %d",
            self.current_model,
            (
                f"Hasta {_MAX_HISTORY_TURNS} turnos"
                if self.context_limit == 0
                else self.context_limit
            ),
            len(history),
        )

    async def close(self) -> None:
        """Cierra el programa que esperaba la próxima pregunta."""
        self._is_closed = True
        async with self._chat_lock:
            await self._discard_next()

    @contextlib.asynccontextmanager
    async def _asked_by(
        self, actor: Actor, other: OtherChannel | None
    ) -> AsyncGenerator[None]:
        """Las herramientas solo funcionan mientras dura una pregunta."""
        self._asker = actor
        remembers_other = any(turn.read_other for turn in self._history)
        try:
            with self._asked.asking(other, remembers_other=remembers_other):
                yield
        finally:
            self._asker = None

    def _get_asker(self) -> Actor:
        """Para las herramientas: actúan a nombre de quien preguntó."""
        if self._asker is None:
            raise RuntimeError("Una herramienta se usó sin que nadie preguntara.")
        return self._asker

    def clear_history(self) -> None:
        """Olvida la conversación."""
        self._history = []

    async def switch_model(self, model: str) -> str:
        """Cambia el modelo activo persistiendo la selección."""
        if model not in AVAILABLE_MODELS:
            return "Error: Modelo desconocido. Usa 'models' para ver la lista."
        cfg = AVAILABLE_MODELS[model]
        if not cfg.enabled:
            return (
                f"Error: El modelo '{model}' está deshabilitado en el plan free tier."
            )

        await self.bot.settings_repo.set_agent_model(model)
        self.current_model = model
        return f"Modelo cambiado a: {cfg.display_name} ({model})"

    def get_rpm_status(self) -> RateLimitStatus:
        """Retorna el estado de rate limit del modelo actual."""
        return self.rate_limiter.get_status(self.current_model)

    def get_all_rpm_status(self) -> list[RateLimitStatus]:
        """Retorna el estado de rate limit de todos los modelos."""
        return self.rate_limiter.get_all_status()

    def _build_base_instructions(self) -> str:
        """Lo que sabe siempre, sin la conversación."""
        channel = self.bot.broadcaster
        return (
            f"{SYSTEM_INSTRUCTIONS}\n\nCONTEXTO DEL CANAL:\n"
            f"- Canal propio: @{channel.username} (ID: {channel.user_id})"
        )

    def _format_history_text(self) -> str:
        """La conversación reciente, que cada programa nuevo recibe al abrirse."""
        if not self._history:
            return ""

        history_to_use = (
            self._history[-self.context_limit :]
            if self.context_limit > 0
            else self._history
        )
        turns: list[str] = []
        for turn in history_to_use:
            safe_q = sanitize_untrusted_text(turn.question)
            safe_r = sanitize_untrusted_text(turn.response)
            turns.append(f"Usuario: {safe_q}")
            turns.append(f"Agente: {safe_r}")

        return (
            "\n\nHISTORIAL DE CONVERSACIÓN RECIENTE CON EL USUARIO "
            "(solo como referencia de contexto previo):\n"
            "<conversation_history>\n" + "\n".join(turns) + "\n</conversation_history>"
        )

    async def _build_turn_prompt(self, message: str) -> str:
        """La pregunta con la hora y los canales, que en las instrucciones envejecen."""
        now_local = datetime.datetime.now()
        now_utc = datetime.datetime.now(datetime.UTC)
        return (
            "CONTEXTO TEMPORAL ACTUAL:\n"
            f"- Local del sistema: {now_local.strftime('%d %b %Y, %H:%M:%S')}\n"
            f"- UTC (Base de datos): {now_utc.strftime('%d %b %Y, %H:%M:%S')}\n\n"
            f"{await self._asked.describe()}\n\n"
            f"{message}"
        )

    async def change_key(self) -> None:
        """Con otra clave, los límites de Google empiezan de nuevo."""
        self.rate_limiter = RateLimiter()
        # El que espera tiene la anterior.
        await self._discard_next()

    def _describe_setup(self, model: str, key: str) -> _Setup:
        instructions = self._build_base_instructions() + self._format_history_text()
        return _Setup(model, instructions, key)

    async def _open(self, setup: _Setup) -> _Program:
        folder = TemporaryDirectory(prefix="bot-tv-agente-", ignore_cleanup_errors=True)
        program = _Program(Agent(self._build_config(setup, folder)), folder)
        try:
            await program.agent.__aenter__()
        except BaseException:
            await asyncio.shield(program.close())
            raise
        return program

    async def _take_next(self, setup: _Setup) -> _Program | None:
        """El que esperaba, si se abrió con lo mismo."""
        if self._next is None or self._next[0] != setup:
            await self._discard_next()
            return None
        opening, self._next = self._next[1], None
        with contextlib.suppress(Exception):
            return await opening
        return None

    async def _discard_next(self) -> None:
        if self._next is None:
            return
        opening, self._next = self._next[1], None
        opening.cancel()
        # Pudo alcanzar a abrirse antes de cancelarlo.
        await asyncio.wait({opening})
        if not opening.cancelled() and opening.exception() is None:
            await opening.result().close()

    def _build_config(
        self, setup: _Setup, folder: TemporaryDirectory[str]
    ) -> LocalAgentConfig:
        """El agente solo puede usar las herramientas de la app.

        La librería trae otras encendidas: leer y escribir archivos de esta carpeta, y
        abrir páginas. Lee mensajes de desconocidos, que podrían pedirle usarlas. Sus
        instrucciones, que son para programar y nombran carpetas de este equipo, también
        se reemplazan.
        """
        return LocalAgentConfig(
            system_instructions=CustomSystemInstructions(text=setup.instructions),
            tools=self.tools,
            model=setup.model,
            api_key=setup.key,
            capabilities=CapabilitiesConfig(enable_subagents=False, enabled_tools=[]),
            workspaces=[],
            policies=[deny_all(), *(allow(tool.__name__) for tool in self.tools)],
            save_dir=folder.name,
            app_data_dir=folder.name,
        )

    async def _send(self, setup: _Setup, message: str) -> tuple[_Program, ChatResponse]:
        """Entrega la pregunta, y dice a qué programa, que hay que cerrar después."""
        prompt = await self._build_turn_prompt(message)
        if program := await self._take_next(setup):
            with contextlib.suppress(Exception):
                return program, await self._send_to(program, prompt)
            LOGGER.warning("El agente que esperaba ya no estaba: se abre otro.")
        program = await self._open(setup)
        return program, await self._send_to(program, prompt)

    async def _send_to(self, program: _Program, prompt: str) -> ChatResponse:
        try:
            return await program.agent.chat(prompt)
        except BaseException:
            await asyncio.shield(program.close())
            raise

    async def _ask(self, model: str, message: str, key: str) -> str:
        """Hace la pregunta, y deja listo el programa de la próxima."""
        history, setup = self._history, self._describe_setup(model, key)
        program, response = await self._send(setup, message)
        try:
            text = await response.text()
        finally:
            await asyncio.shield(program.close())

        self.rate_limiter.record_request(model)
        # Si entretanto se limpió la conversación, esta respuesta ya no es de ella.
        if self._history is history:
            history.append(_Turn(message, text, self._asked.is_tainted))
            del history[:-_MAX_HISTORY_TURNS]
        if not self._is_closed:
            setup = self._describe_setup(model, key)
            self._next = setup, asyncio.create_task(self._open(setup))
        return text

    async def _persist_consumption_logs(
        self, pending_logs: list[tuple[str, float, str]]
    ) -> None:
        """Persiste los registros de consumo en DB fuera de _chat_lock."""
        for model_name, timestamp, log_type in pending_logs:
            try:
                await self.bot.settings_repo.log_api_consumption(
                    model_name, timestamp, log_type
                )
            except Exception as exc:
                LOGGER.warning(
                    "No se pudo registrar consumo de API (%s, %s): %s",
                    model_name,
                    log_type,
                    exc,
                )

    async def chat(
        self, message: str, actor: Actor, other: OtherChannel | None = None
    ) -> AgentAnswer:
        """Envía un mensaje al agente resolviendo rate limits e historial.

        `other`: el canal ajeno por el que se pregunta. Sin él, el propio.
        """
        # Se lee cada vez: pudo cambiar en Configuración.
        key = await self._secrets.get(
            self.bot.context.account_id, AccountSecretName.GEMINI_KEY
        )
        if key is None:
            return AgentAnswer(NO_KEY_MSG, self.current_model, Outcome.REFUSED)

        pending_logs: list[tuple[str, float, str]] = []
        response_text: str | None = None
        used_model = self.current_model
        fallback_used = False
        rate_limit_msg: str | None = None
        unexpected_error_msg: str | None = None

        read: OtherChannel | None = None
        async with self._chat_lock, self._asked_by(actor, other):
            history = self._history
            model_to_use = self.current_model

            if not self.rate_limiter.can_request(model_to_use):
                fallback = self.rate_limiter.find_best_fallback(model_to_use)
                if fallback is None:
                    status = self.rate_limiter.get_status(model_to_use)
                    display_name = AVAILABLE_MODELS[model_to_use].display_name
                    msg_err = f"[Rate Limit] Límite alcanzado para {display_name}."
                    if status.next_slot_in is not None:
                        msg_err += f" Próximo slot libre en {status.next_slot_in:.0f}s."
                    return AgentAnswer(msg_err, model_to_use, Outcome.REFUSED)
                model_to_use = fallback
                fallback_used = True

            used_model = model_to_use
            try:
                response_text = await self._ask(model_to_use, message, key)
                pending_logs.append((model_to_use, time.time(), "request"))
            except Exception as e:
                is_limit, retry_after = is_rate_limit_error(e)
                if is_limit:
                    wait_seconds = retry_after or _DEFAULT_RETRY_AFTER_SECONDS
                    LOGGER.warning(
                        "Error de proveedor/límite para %s (retry_after: %s)",
                        model_to_use,
                        retry_after,
                    )
                    self.rate_limiter.record_rate_limit_hit(model_to_use, wait_seconds)
                    pending_logs.append(
                        (model_to_use, time.time(), f"hit:{wait_seconds}")
                    )

                    if not fallback_used:
                        fallback = self.rate_limiter.find_best_fallback(model_to_use)
                        if fallback:
                            LOGGER.info(
                                "Reintentando consulta con modelo de respaldo: %s",
                                fallback,
                            )
                            try:
                                response_text = await self._ask(fallback, message, key)
                                used_model = fallback
                                fallback_used = True
                                pending_logs.append((fallback, time.time(), "request"))
                            except Exception as fb_err:
                                LOGGER.error(
                                    "Error también en modelo de respaldo %s: %s",
                                    fallback,
                                    fb_err,
                                )
                                fb_is_limit, fb_retry = is_rate_limit_error(fb_err)
                                if fb_is_limit:
                                    fb_wait = fb_retry or _DEFAULT_RETRY_AFTER_SECONDS
                                    self.rate_limiter.record_rate_limit_hit(
                                        fallback, fb_wait
                                    )
                                    pending_logs.append(
                                        (fallback, time.time(), f"hit:{fb_wait}")
                                    )

                    if response_text is None:
                        status = self.rate_limiter.get_status(model_to_use)
                        display_name = AVAILABLE_MODELS[model_to_use].display_name
                        msg_err = (
                            f"[Sobrecarga / Límite] El modelo {display_name} "
                            "no está disponible temporalmente (HTTP 429/503)."
                        )
                        if status.next_slot_in is not None:
                            msg_err += f" Reintenta en {status.next_slot_in:.0f}s."
                        rate_limit_msg = msg_err
                else:
                    LOGGER.exception(
                        "Error al procesar consulta con el agente de IA: %s", e
                    )
                    unexpected_error_msg = (
                        f"Lo siento, ocurrió un error al procesar tu solicitud "
                        f"con el agente de IA: {e}"
                    )

            read = self._asked.was_read

        if pending_logs:
            await self._persist_consumption_logs(pending_logs)
        channel = read.channel if read else None
        is_forgotten = self._history is not history

        if response_text is not None:
            if fallback_used:
                fallback_display = AVAILABLE_MODELS[used_model].display_name
                response_text = f"[Fallback: {fallback_display}] {response_text}"
            outcome = Outcome.DONE
        elif rate_limit_msg is not None:
            response_text, outcome = rate_limit_msg, Outcome.REFUSED
        else:
            response_text, outcome = unexpected_error_msg or "", Outcome.FAILED
        return AgentAnswer(response_text, used_model, outcome, channel, is_forgotten)
