"""Filas de la auditoría y el sello que las encadena."""

from __future__ import annotations

import hashlib
import hmac
import json
from dataclasses import dataclass
from datetime import datetime

# La primera fila no tiene anterior.
FIRST_SEAL = bytes(hashlib.sha256().digest_size)


@dataclass(frozen=True, slots=True)
class AuditRow:
    """Una fila, igual a como está en la base. `detail` es JSON en forma canónica."""

    id: int
    at: datetime
    expires_at: datetime
    account_number: int | None
    category: str
    action: str
    target: str | None
    outcome: str
    started_id: int | None
    detail: str
    origin: str | None
    previous_seal: bytes
    seal: bytes = b""


def canonical_json(value: object) -> str:
    """Un solo texto posible para un mismo contenido, venga de Python o de la base."""
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def compute_seal(key: bytes, row: AuditRow) -> bytes:
    """Sello de una fila: depende de todo su contenido y del sello anterior."""
    content = canonical_json(
        [
            row.id,
            row.at.isoformat(),
            row.expires_at.isoformat(),
            row.account_number,
            row.category,
            row.action,
            row.target,
            row.outcome,
            row.started_id,
            row.detail,
            row.origin,
        ]
    )
    return hmac.digest(key, row.previous_seal + content.encode(), "sha256")


def compute_checkpoint_proof(key: bytes, last_id: int, seal: bytes) -> bytes:
    """Sello del punto hasta donde se borró por vencer."""
    return hmac.digest(key, b"checkpoint" + str(last_id).encode() + seal, "sha256")
