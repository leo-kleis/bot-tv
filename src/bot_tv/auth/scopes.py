"""Permisos de Twitch que se piden a cada cuenta: solo los que usa alguna función."""

from __future__ import annotations

# Lista de otros canales donde se modera
MODERATED_SCOPE = "user:read:moderated_channels"
# Quién está en el chat de otro canal: Twitch solo lo dice a sus moderadores
CHATTERS_SCOPE = "moderator:read:chatters"

_CHAT_SCOPES: frozenset[str] = frozenset(
    {
        # Leer el chat y saber qué se borró
        "user:read:chat",
        "user:write:chat",
        # Ver quién está en el canal
        "chat:read",
        # Banear, desbanear y purgar
        "moderator:manage:banned_users",
        "moderator:manage:chat_messages",
        MODERATED_SCOPE,
        CHATTERS_SCOPE,
    }
)

# Cuenta del streamer: basta con ella para usar toda la app.
BROADCASTER_SCOPES: frozenset[str] = _CHAT_SCOPES | {
    # Enterarse de los baneos hechos fuera de la app
    "channel:moderate",
    # Ver, agregar y quitar moderadores y VIP
    "channel:manage:moderators",
    "channel:manage:vips",
    # Título y categoría
    "channel:manage:broadcast",
    "channel:read:subscriptions",
    "moderator:read:followers",
    "clips:edit",
    "bits:read",
    "channel:read:redemptions",
    "channel:read:predictions",
}

# Cuenta del bot, opcional: habla y modera con su propio nombre.
BOT_SCOPES: frozenset[str] = _CHAT_SCOPES | {
    # Insignia de bot en sus respuestas
    "user:bot",
}
