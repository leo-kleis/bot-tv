-- Los directos de un canal ajeno mientras la cuenta lo tuvo abierto. Una muestra por minuto:
-- dice cuánta gente miraba, y que en ese minuto la app estaba escuchando.
ALTER TABLE "visited_channels" ADD COLUMN "cleared_at" TIMESTAMPTZ;

ALTER TABLE "visited_messages"
    ADD COLUMN "is_moderator" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "is_vip" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "is_subscriber" BOOLEAN NOT NULL DEFAULT false;

-- Quienes escribieron en un canal, y lo último de cada uno.
CREATE INDEX "idx_visited_messages_channel_user_ts"
    ON "visited_messages"("account_id", "channel_id", "user_id", "timestamp" DESC);

CREATE TABLE "visited_streams" (
    "account_id" UUID NOT NULL,
    "stream_id" TEXT NOT NULL,
    "channel_id" TEXT NOT NULL,
    "title" TEXT,
    "category_name" TEXT,
    "started_at" TIMESTAMPTZ NOT NULL,
    "last_seen_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "visited_streams_pkey" PRIMARY KEY ("account_id", "stream_id")
);

CREATE TABLE "visited_samples" (
    "account_id" UUID NOT NULL,
    "stream_id" TEXT NOT NULL,
    "at" TIMESTAMPTZ NOT NULL,
    "viewer_count" INTEGER NOT NULL,

    CONSTRAINT "visited_samples_pkey" PRIMARY KEY ("account_id", "stream_id", "at")
);

CREATE INDEX "idx_visited_streams_channel" ON "visited_streams"("account_id", "channel_id", "started_at" DESC);

ALTER TABLE "visited_streams" ADD CONSTRAINT "visited_streams_account_id_channel_id_fkey"
    FOREIGN KEY ("account_id", "channel_id") REFERENCES "visited_channels"("account_id", "channel_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "visited_samples" ADD CONSTRAINT "visited_samples_account_id_stream_id_fkey"
    FOREIGN KEY ("account_id", "stream_id") REFERENCES "visited_streams"("account_id", "stream_id") ON DELETE CASCADE ON UPDATE CASCADE;
