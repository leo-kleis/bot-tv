from __future__ import annotations

import html
import logging
from collections.abc import Callable, Mapping
from datetime import datetime
from typing import TYPE_CHECKING, Any, Final

import asyncpg
import twitchio

from bot_tv.utils.formatting import format_date
from bot_tv.visited.errors import VisitError

if TYPE_CHECKING:
    from bot_tv.audit import Actor
    from bot_tv.visited import OtherChannel

type AgentToolFn = Callable[..., Any]
# A nombre de quién actúa una herramienta: quien hizo la pregunta en curso.
type AskerFn = Callable[[], Actor]

DEFAULT_TOOL_LIMIT: Final[int] = 10
MAX_TOOL_LIMIT: Final[int] = 100
MAX_VOD_LIMIT: Final[int] = 25

# Cómo puede nombrar el modelo cada rol.
_ROLE_NAMES: Final[dict[str, str]] = {
    "bot": "bot",
    "bots": "bot",
    "moderator": "moderator",
    "moderador": "moderator",
    "mods": "moderator",
    "mod": "moderator",
    "vip": "vip",
    "vips": "vip",
    "subscriber": "subscriber",
    "suscriptor": "subscriber",
    "subscribers": "subscriber",
    "sub": "subscriber",
    "subs": "subscriber",
}


def sanitize_untrusted_text(text: str | None) -> str:
    """Escapa delimitadores XML (< y >) en texto no confiable para prevenir
    inyección de prompts indirecta al cerrar etiquetas de datos.
    """
    if not text:
        return ""
    return html.escape(text, quote=False)


def clamp_limit(limit: int, *, minimum: int = 1, maximum: int = MAX_TOOL_LIMIT) -> int:
    """Acota el parámetro limit al rango permitido."""
    return max(minimum, min(limit, maximum))


def clamp_offset(offset: int) -> int:
    """Asegura que offset no sea negativo."""
    return max(0, offset)


def normalize_non_empty(value: str, field_name: str) -> tuple[str | None, str | None]:
    """Valida que una cadena no esté vacía tras limpiar espacios."""
    cleaned = value.strip()
    if not cleaned:
        return None, f"El parámetro '{field_name}' no puede estar vacío."
    return cleaned, None


def normalize_username(username: str) -> tuple[str | None, str | None]:
    """Normaliza un nombre de usuario de Twitch quitando espacios y '@' inicial."""
    cleaned = username.strip().lstrip("@").strip()
    if not cleaned:
        return None, "El nombre de usuario no puede estar vacío."
    return cleaned, None


def normalize_role_filter(role: str | None) -> tuple[str | None, str | None]:
    """Valida el filtro opcional de rol de canal."""
    if role is None:
        return None, None
    cleaned = role.strip().lower()
    if not cleaned:
        return None, None
    if cleaned not in _ROLE_NAMES:
        return None, (
            f"Rol inválido '{role}'. Valores permitidos: "
            "'bot', 'moderator', 'vip', 'subscriber'."
        )
    return _ROLE_NAMES[cleaned], None


def normalize_iso_timestamp(
    value: str | None, field_name: str
) -> tuple[str | None, str | None]:
    """Normaliza y valida un timestamp ISO 8601 opcional."""
    if value is None:
        return None, None
    cleaned = value.strip()
    if not cleaned:
        return None, None
    normalized = cleaned.replace(" ", "T")
    parse_candidate = (
        f"{normalized[:-1]}+00:00" if normalized.endswith("Z") else normalized
    )
    try:
        datetime.fromisoformat(parse_candidate)
    except ValueError:
        return None, (
            f"Formato de fecha inválido en '{field_name}': '{value}'. "
            "Usa formato ISO 8601 (ej: '2026-06-14T15:00:00')."
        )
    return normalized, None


def format_user_display_name(
    username: str, display_name: str | None, nickname: str | None
) -> str:
    """Formatea de forma segura el nombre visible y apodo de un usuario."""
    safe_name = sanitize_untrusted_text(display_name or username)
    if nickname:
        safe_nick = sanitize_untrusted_text(nickname)
        return f"{safe_name} ({safe_nick})"
    return safe_name


def format_user_details(
    username: str,
    display_name: str | None,
    nickname: str | None,
    followed_at: str | None,
    unfollowed_at: str | None,
) -> str:
    """Formatea la información detallada de un usuario y su estado de seguimiento."""
    name_str = format_user_display_name(username, display_name, nickname)

    if followed_at:
        if unfollowed_at:
            return (
                f"{name_str} - No es seguidor (Siguió el: "
                f"{format_date(followed_at)} - Dejó de seguir el: "
                f"{format_date(unfollowed_at)})"
            )
        return f"{name_str} - Seguidor desde: {format_date(followed_at)}"
    return f"{name_str} - No es seguidor"


def format_user_details_row(row: Mapping[str, Any]) -> str:
    """Formatea un diccionario de fila de usuario delegando a format_user_details."""
    return format_user_details(
        str(row["username"]),
        row.get("display_name"),
        row.get("nickname"),
        row.get("followed_at"),
        row.get("unfollowed_at"),
    )


def describe_other_channel(other: OtherChannel) -> str:
    """Encabeza todo lo que se responde de otro canal: de cuál es, y qué le falta."""
    return (
        f"Canal {other.channel.login}, donde modera el operador. Datos parciales: solo "
        "lo que pasó en vivo mientras lo tuvo abierto, y los seguidores según Twitch.\n"
    )


def format_other_person(row: Mapping[str, Any]) -> str:
    """Alguien de otro canal. Lo que no se sabe se dice: no es un "no"."""
    name = format_user_display_name(
        str(row["username"]), row.get("display_name"), row.get("nickname")
    )
    followed_at = row.get("followed_at")
    if followed_at:
        return f"{name} - Seguidor desde: {format_date(followed_at)}"
    if row.get("is_follow_known"):
        return f"{name} - No sigue el canal"
    return f"{name} - Sin dato de seguimiento"


def extract_user_roles(row: Mapping[str, Any], *, short: bool = False) -> list[str]:
    """Extrae la lista de roles legibles de una fila de usuario."""
    roles: list[str] = []
    if row.get("is_moderator"):
        roles.append("Mod" if short else "Moderador")
    if row.get("is_vip"):
        roles.append("VIP")
    if row.get("is_subscriber"):
        roles.append("Sub" if short else "Suscriptor")
    if row.get("is_bot"):
        roles.append("Bot")
    return roles


async def describe_other_person(other: OtherChannel, username: str) -> str:
    person = await other.find_person(username)
    if person is None:
        return f"No se encontró a '{username}' en {other.channel.login}."
    roles = ", ".join(extract_user_roles(person)) or "Ninguno conocido"
    return (
        f"{describe_other_channel(other)}{format_other_person(person)}\n"
        f"Roles la última vez que escribió: {roles}\n"
        f"Mensajes guardados: {person['message_count']}"
    )


async def list_other_people(other: OtherChannel, **filters: Any) -> str:
    """Una página de la comunidad de otro canal."""
    found = await other.list_people(**filters)
    if not found["users"]:
        return describe_other_channel(other) + "Nadie calza con esos filtros."
    lines = [f"Personas ({len(found['users'])} de {found['total']}):"]
    for row in found["users"]:
        roles = extract_user_roles(row, short=True)
        roles_text = f" [{', '.join(roles)}]" if roles else ""
        lines.append(f"- {format_other_person(row)}{roles_text}")
    return describe_other_channel(other) + "\n".join(lines)


def handle_tool_error(
    logger: logging.Logger,
    context: str,
    exc: Exception,
    *,
    prefix: str = "Error al consultar base de datos",
) -> str:
    """Registra errores de herramientas diferenciando fallos esperados e inesperados."""
    if isinstance(exc, VisitError):  # ya dice qué responder
        return str(exc)
    if isinstance(exc, (ValueError, asyncpg.PostgresError, twitchio.HTTPException)):
        logger.error("%s: %s", context, exc)
    else:
        logger.exception("%s: %s", context, exc)
    return f"{prefix}: {exc}"
