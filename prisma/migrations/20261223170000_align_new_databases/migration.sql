-- Las migraciones anteriores dejaban una base nueva distinta de prisma/schema.prisma: fechas como
-- texto y nombres de la tabla "followers". La base en uso ya se había corregido a mano, así que cada
-- paso revisa primero si hace falta: en ella no cambia nada.
DO $$
DECLARE
    v_type TEXT;
BEGIN
    SELECT data_type INTO v_type FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'chat_history' AND column_name = 'id';
    IF v_type <> 'uuid' THEN
        ALTER TABLE "chat_history" ALTER COLUMN "id" DROP DEFAULT;
        ALTER TABLE "chat_history" ALTER COLUMN "id" TYPE UUID USING gen_random_uuid();
        DROP SEQUENCE IF EXISTS "chat_history_id_seq";
    END IF;

    SELECT data_type INTO v_type FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'chat_history' AND column_name = 'timestamp';
    IF v_type = 'text' THEN
        ALTER TABLE "chat_history" ALTER COLUMN "timestamp" TYPE TIMESTAMPTZ USING "timestamp"::TIMESTAMPTZ;
        ALTER TABLE "chat_history" ALTER COLUMN "timestamp" SET DEFAULT CURRENT_TIMESTAMP;
    END IF;

    SELECT data_type INTO v_type FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'channel_users' AND column_name = 'followed_at';
    IF v_type = 'text' THEN
        ALTER TABLE "channel_users"
            ALTER COLUMN "followed_at" TYPE TIMESTAMPTZ USING NULLIF("followed_at", '')::TIMESTAMPTZ,
            ALTER COLUMN "unfollowed_at" TYPE TIMESTAMPTZ USING NULLIF("unfollowed_at", '')::TIMESTAMPTZ;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'followers_pkey') THEN
        ALTER TABLE "channel_users" RENAME CONSTRAINT "followers_pkey" TO "channel_users_pkey";
    END IF;
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'followers_user_id_fkey') THEN
        ALTER TABLE "channel_users" RENAME CONSTRAINT "followers_user_id_fkey" TO "channel_users_user_id_fkey";
    END IF;
END $$;
