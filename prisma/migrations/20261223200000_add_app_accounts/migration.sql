-- Cuentas de la app, sus sesiones, ajustes del servidor, auditoría y chat de otros canales.
--
-- Solo agrega: ninguna tabla ni columna anterior cambia de contenido, y la versión de la app que
-- no conoce las cuentas sigue funcionando. Lo que se reemplaza (apodos y marcas de bot de "users")
-- se retira en una migración posterior.

-- DropIndex
DROP INDEX "tokens_role_key";

-- AlterTable
ALTER TABLE "api_consumption_log" ADD COLUMN     "account_id" UUID;

-- AlterTable
ALTER TABLE "tokens" ADD COLUMN     "account_id" UUID;

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "number" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified_at" TIMESTAMPTZ,
    "name" TEXT NOT NULL,
    "is_owner" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'active',
    "password_hash" TEXT,
    "password_changed_at" TIMESTAMPTZ,
    "only_strong_sign_in" BOOLEAN NOT NULL DEFAULT false,
    "code_on_new_device" BOOLEAN NOT NULL DEFAULT false,
    "privacy_version" TEXT,
    "privacy_accepted_at" TIMESTAMPTZ,
    "audit_key" TEXT NOT NULL,
    "text_size" DOUBLE PRECISION,
    "hide_bots" BOOLEAN NOT NULL DEFAULT false,
    "agent_model" TEXT,
    "save_visited_chats" BOOLEAN NOT NULL DEFAULT true,
    "visited_retention_days" INTEGER NOT NULL DEFAULT 30,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_channels" (
    "channel_id" TEXT NOT NULL,
    "account_id" UUID NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT true,
    "linked_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_channels_pkey" PRIMARY KEY ("channel_id")
);

-- CreateTable
CREATE TABLE "account_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "device_id" UUID,
    "secret_hash" BYTEA NOT NULL,
    "method" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "confirmed_at" TIMESTAMPTZ,

    CONSTRAINT "account_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_devices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "secret_hash" BYTEA NOT NULL,
    "name" TEXT NOT NULL,
    "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_devices_pkey" PRIMARY KEY ("account_id","id")
);

-- CreateTable
CREATE TABLE "account_passkeys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "credential_id" BYTEA NOT NULL,
    "public_key" BYTEA NOT NULL,
    "sign_count" BIGINT NOT NULL DEFAULT 0,
    "transports" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rp_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ,

    CONSTRAINT "account_passkeys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_secrets" (
    "account_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_secrets_pkey" PRIMARY KEY ("account_id","name")
);

-- CreateTable
CREATE TABLE "one_time_links" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" TEXT NOT NULL,
    "secret_hash" BYTEA NOT NULL,
    "account_id" UUID,
    "email" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "used_at" TIMESTAMPTZ,

    CONSTRAINT "one_time_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sign_in_throttle" (
    "key" BYTEA NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "last_failure_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "blocked_until" TIMESTAMPTZ,

    CONSTRAINT "sign_in_throttle_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "account_people" (
    "account_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "nickname" TEXT,
    "is_bot" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "account_people_pkey" PRIMARY KEY ("account_id","user_id")
);

-- CreateTable
CREATE TABLE "visited_channels" (
    "account_id" UUID NOT NULL,
    "channel_id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "last_visited_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visited_channels_pkey" PRIMARY KEY ("account_id","channel_id")
);

-- CreateTable
CREATE TABLE "visited_messages" (
    "account_id" UUID NOT NULL,
    "id" UUID NOT NULL,
    "channel_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "timestamp" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visited_messages_pkey" PRIMARY KEY ("account_id","id")
);

-- CreateTable
CREATE TABLE "forgotten_people" (
    "account_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forgotten_people_pkey" PRIMARY KEY ("account_id","user_id")
);

-- CreateTable
CREATE TABLE "server_settings" (
    "name" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "is_secret" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "server_settings_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" BIGINT NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "account_number" INTEGER,
    "category" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT,
    "outcome" TEXT NOT NULL,
    "started_id" BIGINT,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "origin" TEXT,
    "previous_seal" BYTEA NOT NULL,
    "seal" BYTEA NOT NULL,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_checkpoint" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "last_id" BIGINT NOT NULL,
    "seal" BYTEA NOT NULL,
    "proof" BYTEA NOT NULL,

    CONSTRAINT "audit_checkpoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "account_number" INTEGER,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "reviewed_at" TIMESTAMPTZ,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accounts_number_key" ON "accounts"("number");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_email_key" ON "accounts"("email");

-- CreateIndex
CREATE INDEX "idx_account_channels_account" ON "account_channels"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "account_sessions_secret_hash_key" ON "account_sessions"("secret_hash");

-- CreateIndex
CREATE INDEX "idx_account_sessions_account" ON "account_sessions"("account_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "account_devices_secret_hash_key" ON "account_devices"("secret_hash");

-- CreateIndex
CREATE UNIQUE INDEX "account_passkeys_credential_id_key" ON "account_passkeys"("credential_id");

-- CreateIndex
CREATE INDEX "idx_account_passkeys_account" ON "account_passkeys"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "one_time_links_secret_hash_key" ON "one_time_links"("secret_hash");

-- CreateIndex
CREATE INDEX "idx_one_time_links_account" ON "one_time_links"("account_id", "kind");

-- CreateIndex
CREATE INDEX "idx_one_time_links_expires" ON "one_time_links"("expires_at");

-- CreateIndex
CREATE INDEX "idx_visited_messages_channel_ts" ON "visited_messages"("account_id", "channel_id", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "idx_visited_messages_user_ts" ON "visited_messages"("account_id", "user_id", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "idx_visited_messages_ts" ON "visited_messages"("timestamp");

-- CreateIndex
CREATE INDEX "idx_audit_log_at" ON "audit_log"("at" DESC);

-- CreateIndex
CREATE INDEX "idx_audit_log_account" ON "audit_log"("account_number", "id" DESC);

-- CreateIndex
CREATE INDEX "idx_audit_log_category" ON "audit_log"("category", "id" DESC);

-- CreateIndex
CREATE INDEX "idx_alerts_pending" ON "alerts"("reviewed_at", "at" DESC);

-- CreateIndex
CREATE INDEX "idx_api_consumption_account_ts" ON "api_consumption_log"("account_id", "timestamp");

-- CreateIndex
-- NULLS NOT DISTINCT: las filas sin cuenta siguen siendo una por rol, como antes.
-- Las que no tienen rol son anteriores a Configuración: puede haber varias.
CREATE UNIQUE INDEX "tokens_account_role_key" ON "tokens"("account_id", "role") NULLS NOT DISTINCT
    WHERE "role" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "api_consumption_log" ADD CONSTRAINT "api_consumption_log_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_channels" ADD CONSTRAINT "account_channels_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_sessions" ADD CONSTRAINT "account_sessions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_sessions" ADD CONSTRAINT "account_sessions_account_id_device_id_fkey" FOREIGN KEY ("account_id", "device_id") REFERENCES "account_devices"("account_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_devices" ADD CONSTRAINT "account_devices_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_passkeys" ADD CONSTRAINT "account_passkeys_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_secrets" ADD CONSTRAINT "account_secrets_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "one_time_links" ADD CONSTRAINT "one_time_links_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_people" ADD CONSTRAINT "account_people_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_people" ADD CONSTRAINT "account_people_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visited_channels" ADD CONSTRAINT "visited_channels_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visited_messages" ADD CONSTRAINT "visited_messages_account_id_channel_id_fkey" FOREIGN KEY ("account_id", "channel_id") REFERENCES "visited_channels"("account_id", "channel_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forgotten_people" ADD CONSTRAINT "forgotten_people_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reglas que Prisma no sabe expresar ----------------------------------------------------------

-- Hay un solo dueño, y cada cuenta muestra un solo canal.
CREATE UNIQUE INDEX "accounts_owner_key" ON "accounts"("is_owner") WHERE "is_owner";
CREATE UNIQUE INDEX "account_channels_current_key" ON "account_channels"("account_id") WHERE "is_current";

ALTER TABLE "accounts"
    ADD CONSTRAINT "accounts_email_check" CHECK ("email" = lower("email")),
    ADD CONSTRAINT "accounts_status_check" CHECK ("status" IN ('active', 'suspended')),
    ADD CONSTRAINT "accounts_retention_check" CHECK ("visited_retention_days" BETWEEN 1 AND 365);
ALTER TABLE "account_sessions"
    ADD CONSTRAINT "account_sessions_method_check" CHECK ("method" IN ('password', 'twitch', 'passkey', 'link', 'install'));
ALTER TABLE "one_time_links"
    ADD CONSTRAINT "one_time_links_kind_check" CHECK ("kind" IN ('invite', 'verify_email', 'change_email', 'reset_password', 'sign_in_code', 'close_session')),
    -- Una invitación es la única sin cuenta.
    ADD CONSTRAINT "one_time_links_account_check" CHECK (("account_id" IS NULL) = ("kind" = 'invite'));
ALTER TABLE "audit_log"
    ADD CONSTRAINT "audit_log_outcome_check" CHECK ("outcome" IN ('started', 'done', 'refused', 'failed'));
ALTER TABLE "audit_checkpoint"
    ADD CONSTRAINT "audit_checkpoint_single_check" CHECK ("id" = 1);

-- La auditoría no se cambia, y solo se borra lo que ya venció. Quien administra la base puede quitar
-- estas reglas: para eso cada fila lleva además un sello, que la app comprueba.
CREATE FUNCTION "protect_audit_log"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND OLD."expires_at" < now() THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'La auditoría no se puede cambiar ni borrar antes de que venza.'
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "audit_log_protect_rows" BEFORE UPDATE OR DELETE ON "audit_log"
    FOR EACH ROW EXECUTE FUNCTION "protect_audit_log"();
CREATE TRIGGER "audit_log_protect_table" BEFORE TRUNCATE ON "audit_log"
    FOR EACH STATEMENT EXECUTE FUNCTION "protect_audit_log"();
