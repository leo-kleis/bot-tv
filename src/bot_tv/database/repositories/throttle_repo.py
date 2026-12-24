"""Tabla sign_in_throttle. Las claves son huellas: no dicen de quién son."""

from __future__ import annotations

from collections.abc import Collection, Mapping
from datetime import datetime, timedelta

from bot_tv.database.repositories.base import BaseRepository


class ThrottleRepository(BaseRepository):
    """Intentos seguidos, y hasta cuándo esperar."""

    async def reserve(
        self, keys: Mapping[bytes, int], forget_after: timedelta
    ) -> dict[bytes, datetime]:
        """Cuenta un intento en cada clave, salvo que alguna esté en espera.

        Recibe cuántos intentos tiene libres cada una y retorna las que esperan. Desde
        ahí la espera se duplica: 30 segundos, 1 minuto, 2... hasta 1 hora.
        """
        rows = await self._fetch(
            """
            WITH wanted AS (
                SELECT * FROM unnest($1::bytea[], $2::int[]) AS w(key, free)
            ), blocked AS (
                SELECT t.key, t.blocked_until FROM sign_in_throttle t
                JOIN wanted USING (key) WHERE t.blocked_until > now()
            ), counted AS (
                INSERT INTO sign_in_throttle AS t (key, failures, last_failure_at)
                SELECT key, 1, now() FROM wanted
                WHERE NOT EXISTS (SELECT 1 FROM blocked)
                ORDER BY key
                ON CONFLICT (key) DO UPDATE SET
                    last_failure_at = now(),
                    (failures, blocked_until) = (
                        SELECT n.failures, CASE WHEN n.failures >= w.free THEN now()
                            + least(30 * 2 ^ least(n.failures - w.free, 7), 3600)
                            * interval '1 second' END
                        FROM wanted w, LATERAL (
                            SELECT CASE WHEN t.last_failure_at < now() - $3::interval
                                THEN 1 ELSE t.failures + 1 END AS failures
                        ) n
                        WHERE w.key = EXCLUDED.key
                    )
                -- Otro intento a la vez pudo iniciar la espera.
                WHERE t.blocked_until IS NULL OR t.blocked_until <= now()
                RETURNING t.key
            )
            SELECT w.key, coalesce(
                b.blocked_until, now() + interval '30 seconds'
            ) AS blocked_until
            FROM wanted w LEFT JOIN blocked b USING (key)
            WHERE b.key IS NOT NULL OR (
                NOT EXISTS (SELECT 1 FROM blocked)
                AND w.key NOT IN (SELECT key FROM counted)
            )
            """,
            list(keys),
            list(keys.values()),
            forget_after,
            context_label="límite de intentos",
        )
        return {row["key"]: row["blocked_until"] for row in rows}

    async def succeed(
        self, forgotten: Collection[bytes], address: bytes | None
    ) -> None:
        """Olvida unas claves y descuenta un intento a la de la dirección."""
        await self._execute(
            """
            WITH gone AS (
                DELETE FROM sign_in_throttle WHERE key = ANY($1::bytea[])
            )
            UPDATE sign_in_throttle
            SET failures = greatest(failures - 1, 0), blocked_until = NULL
            WHERE key = $2
            """,
            list(forgotten),
            address,
            context_label="intentos olvidados",
        )
