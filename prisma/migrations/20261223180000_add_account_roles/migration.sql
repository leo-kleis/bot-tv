-- Cada cuenta de Twitch guarda para qué se usa y qué permisos dio. Solo agrega columnas: las filas
-- anteriores quedan sin rol, y la app las ignora hasta que esa cuenta se conecte en Configuración.
ALTER TABLE "tokens"
    ADD COLUMN "role" TEXT,
    ADD COLUMN "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "connected_at" TIMESTAMPTZ;

ALTER TABLE "tokens" ADD CONSTRAINT "tokens_role_check" CHECK ("role" IN ('bot', 'broadcaster'));

-- Una sola cuenta por rol.
CREATE UNIQUE INDEX "tokens_role_key" ON "tokens"("role");
