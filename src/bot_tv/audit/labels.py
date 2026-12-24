"""Cómo se nombra cada acción para quien lee la auditoría."""

from __future__ import annotations

from bot_tv.audit.events import Action, Category, Outcome

CATEGORY_LABELS: dict[Category, str] = {
    Category.ACCESS: "Acceso",
    Category.ACCOUNT: "Cuenta",
    Category.TWITCH: "Twitch",
    Category.MODERATION: "Moderación",
    Category.CHANNEL: "Canal",
    Category.AGENT: "Agente",
    Category.SECURITY: "Seguridad",
    Category.ADMIN: "Administración",
}

OUTCOME_LABELS: dict[Outcome, str] = {
    Outcome.STARTED: "Sin terminar",
    Outcome.DONE: "Hecho",
    Outcome.REFUSED: "Rechazado",
    Outcome.FAILED: "Falló",
}

ACTION_LABELS: dict[Action, str] = {
    Action.SIGN_IN: "Entrar",
    Action.REQUEST_CODE: "Pedir un código para entrar",
    Action.SIGN_OUT: "Cerrar sesión",
    Action.NEW_DEVICE: "Entrar desde un equipo nuevo",
    Action.CLOSE_SESSION: "Cerrar un dispositivo",
    Action.RECOVER_PASSWORD: "Recuperar la contraseña",
    Action.CONFIRM_IDENTITY: "Confirmar quién es",
    Action.CREATE_ACCOUNT: "Crear la cuenta",
    Action.CHANGE_EMAIL: "Cambiar el correo",
    Action.VERIFY_EMAIL: "Confirmar el correo",
    Action.CHANGE_PASSWORD: "Cambiar la contraseña",
    Action.ADD_PASSKEY: "Agregar una llave de acceso",
    Action.REMOVE_PASSKEY: "Quitar una llave de acceso",
    Action.CHANGE_PROTECTION: "Cambiar un refuerzo",
    Action.CHANGE_PREFERENCE: "Cambiar una preferencia",
    Action.CHANGE_SERVICE_KEY: "Cambiar la clave de un servicio",
    Action.EXPORT_DATA: "Exportar sus datos",
    Action.DELETE_ACCOUNT: "Borrar la cuenta",
    Action.FORGET_PERSON: "Olvidar a una persona",
    Action.REMEMBER_PERSON: "Volver a guardar a una persona",
    Action.LINK_TWITCH: "Vincular Twitch",
    Action.UNLINK_TWITCH: "Desvincular Twitch",
    Action.TWITCH_SESSION_ENDED: "Vencer la sesión de Twitch",
    Action.START_BOT: "Iniciar el bot",
    Action.BAN: "Banear",
    Action.UNBAN: "Desbanear",
    Action.PURGE: "Purgar",
    Action.DELETE_MESSAGE: "Borrar un mensaje",
    Action.CLEAR_CHAT: "Limpiar el chat",
    Action.UPDATE_STREAM: "Cambiar el título o la categoría",
    Action.CHANGE_ROLES: "Cambiar roles",
    Action.CHANGE_NICKNAME: "Cambiar un apodo",
    Action.MARK_AS_BOT: "Marcar como bot",
    Action.CREATE_CLIP: "Crear un clip",
    Action.SEND_MESSAGE: "Enviar un mensaje",
    Action.VISIT_CHANNEL: "Abrir el chat de un canal",
    Action.SYNC_FOLLOWERS: "Sincronizar seguidores",
    Action.SYNC_ROLES: "Sincronizar roles",
    Action.ASK_AGENT: "Consultar al agente",
    Action.CHANGE_MODEL: "Cambiar el modelo del agente",
    Action.CLEAR_CONVERSATION: "Limpiar la conversación del agente",
    Action.ACCESS_DENIED: "Abrir algo sin permiso",
    Action.FOREIGN_DATA: "Pedir un dato de otra cuenta",
    Action.LIMIT_EXCEEDED: "Superar un límite de intentos",
    Action.INSTALL: "Instalar la app",
    Action.INVITE: "Invitar",
    Action.SUSPEND_ACCOUNT: "Suspender una cuenta",
    Action.RESTORE_ACCOUNT: "Reactivar una cuenta",
    Action.CLOSE_ACCOUNT_SESSIONS: "Cerrar sesiones de una cuenta",
    Action.CHANGE_SETTING: "Cambiar un ajuste del servidor",
    Action.VIEW_ACTIVITY: "Mirar la actividad",
    Action.EXPORT_ACTIVITY: "Exportar la actividad",
    Action.VERIFY_AUDIT: "Comprobar la auditoría",
    Action.VIEW_LOGS: "Mirar los registros",
    Action.DOWNLOAD_MASTER_KEY: "Descargar la clave maestra",
    Action.SHUT_DOWN: "Apagar el servidor",
}


def label_action(code: str) -> str:
    """El nombre de una acción. Una de otra versión de la app queda con su código."""
    return ACTION_LABELS.get(Action(code), code) if code in set(Action) else code
