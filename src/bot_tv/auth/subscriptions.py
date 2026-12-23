"""Suscripciones de EventSub del canal."""

from __future__ import annotations

from twitchio import eventsub


def channel_subscriptions(
    user_id: str, bot_id: str
) -> list[eventsub.SubscriptionPayload]:
    """Eventos de Twitch que la app escucha en el canal."""
    return [
        eventsub.ChatMessageSubscription(broadcaster_user_id=user_id, user_id=bot_id),
        eventsub.StreamOnlineSubscription(broadcaster_user_id=user_id),
        eventsub.StreamOfflineSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelUpdateSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelRaidSubscription(to_broadcaster_user_id=user_id),
        eventsub.ChannelSubscribeSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelSubscribeMessageSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelSubscriptionGiftSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelCheerSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelPointsRedeemAddSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelPredictionBeginSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelPredictionProgressSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelPredictionLockSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelPredictionEndSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelBanSubscription(broadcaster_user_id=user_id),
        eventsub.ChannelUnbanSubscription(broadcaster_user_id=user_id),
        eventsub.ChatClearSubscription(broadcaster_user_id=user_id, user_id=bot_id),
        eventsub.ChatClearUserMessagesSubscription(
            broadcaster_user_id=user_id, user_id=bot_id
        ),
        eventsub.ChatMessageDeleteSubscription(
            broadcaster_user_id=user_id, user_id=bot_id
        ),
        eventsub.ChannelFollowSubscription(
            broadcaster_user_id=user_id, moderator_user_id=bot_id
        ),
    ]
