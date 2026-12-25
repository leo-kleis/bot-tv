-- Canales favoritos de cada cuenta, y desde cuándo mostrar los últimos visitados.
ALTER TABLE "accounts" ADD COLUMN "recent_cleared_at" TIMESTAMPTZ;

CREATE TABLE "favorite_channels" (
    "account_id" UUID NOT NULL,
    "channel_id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorite_channels_pkey" PRIMARY KEY ("account_id", "channel_id")
);

ALTER TABLE "favorite_channels" ADD CONSTRAINT "favorite_channels_account_id_fkey"
    FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
