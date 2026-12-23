"""Permisos de Twitch que se piden a cada cuenta."""

from __future__ import annotations

# Cuenta del bot: lo que necesita para actuar (user:*, chat:*, moderator:*)
BOT_SCOPES: frozenset[str] = frozenset(
    {
        # Chat y bot
        "user:read:chat",
        "user:write:chat",
        "user:bot",
        "chat:read",
        "chat:edit",
        # Broadcast (usuario)
        "user:read:broadcast",
        "user:edit:broadcast",
        # Moderación (el bot actúa como moderador)
        "moderation:read",
        "moderator:manage:announcements",
        "moderator:read:chat_settings",
        "moderator:manage:chat_settings",
        "moderator:read:chatters",
        "moderator:read:moderators",
        "moderator:read:shield_mode",
        "moderator:manage:shield_mode",
        "moderator:read:guest_star",
        "moderator:manage:guest_star",
        # Clips
        "clips:edit",
        # Otros
        "user:read:email",
        # Gestión de bans y mensajes del chat
        "moderator:manage:banned_users",
        "moderator:manage:chat_messages",
    }
)

# Cuenta del streamer: lo que el dueño del canal concede (channel:*, analytics:*...)
BROADCASTER_SCOPES: frozenset[str] = frozenset(
    {
        # Chat y bot
        "channel:bot",
        "user:read:chat",
        "user:write:chat",
        "channel:moderate",
        # Moderación (el dueño concede permisos de moderación)
        "moderator:manage:banned_users",
        "moderator:manage:chat_messages",
        # Anuncios y ads
        "channel:manage:ads",
        "channel:read:ads",
        # Broadcast (canal)
        "channel:manage:broadcast",
        # Predicciones y encuestas
        "channel:read:predictions",
        "channel:manage:predictions",
        "channel:read:polls",
        "channel:manage:polls",
        # Redenciones y recompensas
        "channel:read:redemptions",
        "channel:manage:redemptions",
        # Suscripciones
        "channel:read:subscriptions",
        # VIPs
        "channel:read:vips",
        "channel:manage:vips",
        # Moderadores
        "channel:manage:moderators",
        # Videos y clips
        "channel:manage:videos",
        # Programación
        "channel:manage:schedule",
        # Extensiones
        "channel:manage:extensions",
        # Analíticas
        "analytics:read:extensions",
        "analytics:read:games",
        "bits:read",
        # Otros
        "channel:read:charity",
        "channel:edit:commercial",
        "channel:read:editors",
        "channel:read:goals",
        "channel:read:guest_star",
        "channel:manage:guest_star",
        "channel:read:hype_train",
        # Seguidores
        "moderator:read:followers",
        # Clips
        "clips:edit",
    }
)
