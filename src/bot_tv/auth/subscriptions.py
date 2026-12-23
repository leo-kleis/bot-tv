"""Suscripciones de EventSub del canal."""

from __future__ import annotations

from twitchio import eventsub


def channel_subscriptions(
    channel_id: str, reader_id: str
) -> list[tuple[eventsub.SubscriptionPayload, str]]:
    """Eventos que la app escucha en el canal, cada uno con la cuenta que los pide.

    `reader_id` es quien lee el chat: el bot si está conectado, o el mismo streamer.
    """
    channel = {"broadcaster_user_id": channel_id}
    reader = {**channel, "user_id": reader_id}
    chat: list[eventsub.SubscriptionPayload] = [
        eventsub.ChatMessageSubscription(**reader),
        eventsub.ChatClearSubscription(**reader),
        eventsub.ChatClearUserMessagesSubscription(**reader),
        eventsub.ChatMessageDeleteSubscription(**reader),
    ]
    events: list[eventsub.SubscriptionPayload] = [
        eventsub.StreamOnlineSubscription(**channel),
        eventsub.StreamOfflineSubscription(**channel),
        eventsub.ChannelUpdateSubscription(**channel),
        eventsub.ChannelRaidSubscription(to_broadcaster_user_id=channel_id),
        eventsub.ChannelSubscribeSubscription(**channel),
        eventsub.ChannelSubscribeMessageSubscription(**channel),
        eventsub.ChannelSubscriptionGiftSubscription(**channel),
        eventsub.ChannelCheerSubscription(**channel),
        eventsub.ChannelPointsRedeemAddSubscription(**channel),
        eventsub.ChannelPredictionBeginSubscription(**channel),
        eventsub.ChannelPredictionProgressSubscription(**channel),
        eventsub.ChannelPredictionLockSubscription(**channel),
        eventsub.ChannelPredictionEndSubscription(**channel),
        eventsub.ChannelBanSubscription(**channel),
        eventsub.ChannelUnbanSubscription(**channel),
        eventsub.ChannelFollowSubscription(**channel, moderator_user_id=channel_id),
    ]
    return [
        *((payload, reader_id) for payload in chat),
        *((payload, channel_id) for payload in events),
    ]
