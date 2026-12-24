"""Acceso a la auditoría. Solo agrega, y borra lo que ya venció."""

from __future__ import annotations

import json
from collections.abc import Sequence

import asyncpg

from bot_tv.audit.seal import AuditRow, canonical_json
from bot_tv.database.repositories.base import BaseRepository

COLUMNS = (
    "id, at, expires_at, account_number, category, action, target, outcome, "
    "started_id, detail, origin, previous_seal, seal"
)


def to_row(record: asyncpg.Record) -> AuditRow:
    """Una fila con todas las columnas de `COLUMNS`."""
    values = dict(record)
    # PostgreSQL guarda el JSON a su manera: se vuelve a la forma que se selló.
    values["detail"] = canonical_json(json.loads(values["detail"]))
    return AuditRow(**values)


class AuditRepository(BaseRepository):
    """Tablas audit_log y audit_checkpoint."""

    async def insert(self, rows: Sequence[AuditRow]) -> None:
        """Agrega filas en una sola operación.

        Falla con `UniqueViolationError` si otra copia de la app ya usó esos números.
        """
        # `COLUMNS` es una constante de este módulo, no un dato de afuera.
        query = f"""
            INSERT INTO audit_log ({COLUMNS})
            SELECT * FROM unnest(
                $1::bigint[], $2::timestamptz[], $3::timestamptz[], $4::int[],
                $5::text[], $6::text[], $7::text[], $8::text[], $9::bigint[],
                $10::jsonb[], $11::text[], $12::bytea[], $13::bytea[]
            )
        """  # noqa: S608
        await self._execute(
            query,
            [row.id for row in rows],
            [row.at for row in rows],
            [row.expires_at for row in rows],
            [row.account_number for row in rows],
            [row.category for row in rows],
            [row.action for row in rows],
            [row.target for row in rows],
            [row.outcome for row in rows],
            [row.started_id for row in rows],
            [row.detail for row in rows],
            [row.origin for row in rows],
            [row.previous_seal for row in rows],
            [row.seal for row in rows],
            context_label="auditoría",
        )

    async def get_head(self) -> tuple[int, bytes] | None:
        """Id y sello de la última fila, aunque ya se haya borrado por vencer."""
        row = await self._fetchrow(
            """
            SELECT id, seal FROM audit_log
            UNION ALL SELECT last_id, seal FROM audit_checkpoint
            ORDER BY id DESC LIMIT 1
            """,
            context_label="última fila de la auditoría",
        )
        return (row["id"], row["seal"]) if row else None

    async def get_seal(self, row_id: int) -> bytes | None:
        row = await self._fetchrow(
            "SELECT seal FROM audit_log WHERE id = $1",
            row_id,
            context_label="sello de la auditoría",
        )
        return row["seal"] if row else None

    async def get_page(self, after_id: int, limit: int) -> list[AuditRow]:
        """Filas siguientes a una, de la más antigua a la más nueva."""
        # `COLUMNS` es una constante de este módulo, no un dato de afuera.
        query = f"""
            SELECT {COLUMNS} FROM audit_log WHERE id > $1 ORDER BY id LIMIT $2
        """  # noqa: S608
        rows = await self._fetch(
            query, after_id, limit, context_label="página de la auditoría"
        )
        return [to_row(row) for row in rows]

    async def get_page_of(
        self, account_number: int, after_id: int, limit: int
    ) -> list[AuditRow]:
        """Lo mismo, solo con lo de una cuenta."""
        query = f"""
            SELECT {COLUMNS} FROM audit_log
            WHERE account_number = $1 AND id > $2 ORDER BY id LIMIT $3
        """  # noqa: S608
        rows = await self._fetch(
            query,
            account_number,
            after_id,
            limit,
            context_label="página de una cuenta en la auditoría",
        )
        return [to_row(row) for row in rows]

    async def get_checkpoint(self) -> tuple[int, bytes, bytes] | None:
        """Última fila borrada por vencer: su id, su sello y la prueba del registro."""
        row = await self._fetchrow(
            "SELECT last_id, seal, proof FROM audit_checkpoint",
            context_label="borrado de la auditoría",
        )
        return (row["last_id"], row["seal"], row["proof"]) if row else None

    async def get_last_expired(self) -> tuple[int, bytes] | None:
        """Última fila vencida antes de la primera vigente.

        Solo se borra desde el principio: un hueco al medio parecería una alteración.
        """
        row = await self._fetchrow(
            """
            SELECT id, seal FROM audit_log
            WHERE id < COALESCE(
                (SELECT min(id) FROM audit_log WHERE expires_at >= now()),
                (SELECT max(id) + 1 FROM audit_log)
            )
            ORDER BY id DESC LIMIT 1
            """,
            context_label="auditoría vencida",
        )
        return (row["id"], row["seal"]) if row else None

    async def delete_expired(self, last_id: int, seal: bytes, proof: bytes) -> None:
        """Borra hasta una fila y deja anotado hasta dónde."""

        async def _delete(conn: asyncpg.Connection) -> None:
            await conn.execute("DELETE FROM audit_log WHERE id <= $1", last_id)
            await conn.execute(
                """
                INSERT INTO audit_checkpoint (id, last_id, seal, proof)
                VALUES (1, $1, $2, $3)
                ON CONFLICT (id) DO UPDATE SET
                    last_id = EXCLUDED.last_id,
                    seal = EXCLUDED.seal,
                    proof = EXCLUDED.proof
                -- Otra copia de la app pudo borrar más entretanto.
                WHERE audit_checkpoint.last_id < EXCLUDED.last_id
                """,
                last_id,
                seal,
                proof,
            )

        await self._with_transaction(_delete, "borrar auditoría vencida")
