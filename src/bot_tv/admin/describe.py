"""Lo que guarda cada fila de la auditoría, en palabras.

Un dato de otra versión de la app, que aquí no está, sale con su nombre interno.
"""

from __future__ import annotations

from collections.abc import Mapping

from bot_tv.accounts import AccessProblem, SignInMethod
from bot_tv.audit import AuditProblem
from bot_tv.audit.events import DetailValue
from bot_tv.audit.labels import CATEGORY_LABELS, label_action
from bot_tv.events import VisitRole

_NAMES = {
    "account": "Cuenta creada",
    "action": "Al intentar",
    "address": "Dirección",
    "address_before": "Dirección antes",
    "after": "Después",
    "as": "Escribió como",
    "audit_after": "Actividad ahora, en días",
    "audit_before": "Actividad antes, en días",
    "before": "Antes",
    "by_agent": "Lo hizo el agente",
    "category_before": "Categoría antes",
    "category_id": "Categoría nueva",
    "changed": "Hubo cambios",
    "channel": "Canal",
    "characters": "Caracteres",
    "checked": "Registros comprobados",
    "from": "Desde",
    "days": "Días que se guarda",
    "group": "Grupo",
    "has_one": "Quedó una puesta",
    "hide_bots": "Ocultar bots",
    "is_saving": "Se guarda",
    "kind": "Qué pidió",
    "logs_after": "Registros ahora, en días",
    "logs_before": "Registros antes, en días",
    "method": "Cómo",
    "model": "Modelo",
    "moderator": "Moderador",
    "moderator_before": "Moderador antes",
    "name": "Nombre",
    "new_device": "Equipo nuevo",
    "on": "Activado",
    "outcome": "Resultado",
    "previous": "Correo anterior",
    "problem": "Problema",
    "role": "Cuenta de Twitch",
    "session": "Sesiones",
    "site": "Sitio",
    "step": "Paso",
    "subscriber": "Suscriptor",
    "text": "Texto buscado",
    "text_size": "Tamaño del texto",
    "title": "Título nuevo",
    "title_before": "Título antes",
    "unread": "Sin respuesta de Twitch",
    "url": "Enlace",
    "user_id": "Número en Twitch",
    "vip": "VIP",
    "vip_before": "VIP antes",
    "visit_role": "Rol en ese canal",
    "which": "Cuáles",
}

_METHODS = {
    SignInMethod.PASSWORD: "Con contraseña",
    SignInMethod.TWITCH: "Con Twitch",
    SignInMethod.PASSKEY: "Con llave de acceso",
    SignInMethod.LINK: "Con un enlace del correo",
    SignInMethod.INSTALL: "Al instalar",
}

_VALUES: Mapping[str, Mapping[str, str]] = {
    "from": {"notice": "El aviso del correo"},
    "group": {group.value: name for group, name in CATEGORY_LABELS.items()},
    "kind": {
        "message": "Un mensaje",
        "person": "Una persona",
        "sender": "Escribir con otra cuenta de Twitch",
        "stream": "Un directo",
    },
    "method": {method.value: name for method, name in _METHODS.items()},
    "problem": {
        AuditProblem.CHANGED: "Un registro cambió",
        AuditProblem.MISSING: "Faltan registros",
        AuditProblem.NEWEST_MISSING: "Faltan los más nuevos",
        AuditProblem.CHECKPOINT: "Cambió hasta dónde se había borrado",
    },
    "role": {"broadcaster": "Streamer", "bot": "Bot"},
    "session": {"all": "Todas"},
    "step": {
        "requested": "Pedido",
        "changed": "Cambiado",
        "server_file": "Con el archivo del servidor",
    },
    "visit_role": {
        VisitRole.MODERATOR: "Moderador",
        VisitRole.VIP: "VIP",
        VisitRole.SUBSCRIBER: "Suscriptor",
        VisitRole.NONE: "Sin rol",
    },
    "which": {"one": "Uno", "others": "Todos los demás"},
}

_TARGETS = {
    "code_on_new_device": "Código al correo en un equipo nuevo",
    "favorite_channels": "Canales favoritos",
    "gemini": "Gemini",
    "google_app": "Claves de Google",
    "mail": "Cuenta que envía los correos",
    "only_strong_sign_in": "Entrar solo con llave o Twitch",
    "privacy_contact": "Contacto para datos personales",
    "public_url": "Dirección pública",
    "recent_channels": "Limpiar los últimos canales visitados",
    "retention": "Cuánto se guarda",
    "twitch_app": "Aplicación de Twitch",
    "visited_chats": "Guardar el chat de otros canales",
}

_REASONS: Mapping[str, str] = {
    AccessProblem.WRONG_DATA: "Los datos no coinciden",
    AccessProblem.SUSPENDED: "La cuenta está suspendida",
    AccessProblem.ONLY_STRONG: "Esa cuenta entra solo con llave o Twitch",
    AccessProblem.EMAIL_UNVERIFIED: "Falta confirmar el correo",
    AccessProblem.BAD_LINK: "El enlace venció o ya se usó",
    AccessProblem.WRONG_CODE: "El código no coincide",
    AccessProblem.TWITCH_NOT_LINKED: "Esa cuenta de Twitch no está vinculada",
    AccessProblem.PASSKEY_FAILED: "La llave no se pudo comprobar",
    "already_installed": "La app ya estaba instalada",
    "already_registered": "Ese correo ya tenía cuenta",
    "other_account": "La llave es de otra cuenta",
}


def describe_target(target: str | None) -> str | None:
    return _TARGETS.get(target, target) if target else None


def describe_reason(detail: Mapping[str, DetailValue]) -> str | None:
    """Por qué no se hizo."""
    reason = detail.get("reason")
    if reason is None:
        return None
    text = str(reason)
    if text.isidentifier() and text[0].isupper():
        return f"Error de la app: {text}"  # el nombre de una excepción
    return _REASONS.get(text, text)


def describe_detail(detail: Mapping[str, DetailValue]) -> list[tuple[str, str]]:
    """Cada dato con su nombre. El motivo va aparte."""
    return [
        (_NAMES.get(name, name), _describe_value(name, value))
        for name, value in detail.items()
        if name != "reason" and value is not None
    ]


def _describe_value(name: str, value: DetailValue) -> str:
    if isinstance(value, bool):
        return "Sí" if value else "No"
    text = str(value)
    if name == "action":
        return label_action(text)
    if name == "session" and text not in _VALUES["session"]:
        return "Una"
    return _VALUES.get(name, {}).get(text, text)
