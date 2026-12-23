"""Comprobación de la cadena de sellos."""

from __future__ import annotations

import asyncio
import hmac
from dataclasses import dataclass
from enum import StrEnum
from typing import TYPE_CHECKING

from bot_tv.audit.seal import FIRST_SEAL, compute_checkpoint_proof, compute_seal

if TYPE_CHECKING:
    from bot_tv.audit.mirror import AuditMirror
    from bot_tv.database.repositories.audit_repo import AuditRepository

_PAGE_ROWS = 1000


class AuditProblem(StrEnum):
    """Qué se encontró, para decirlo en palabras en la interfaz."""

    CHANGED = "changed"
    MISSING = "missing"
    NEWEST_MISSING = "newest_missing"
    CHECKPOINT = "checkpoint"


@dataclass(frozen=True, slots=True)
class AuditReport:
    """Resultado de una comprobación."""

    checked: int
    problem: AuditProblem | None = None
    # Fila donde se notó.
    row_id: int | None = None
    # Sin copia fuera de la base no se puede saber si faltan las más nuevas.
    has_mirror: bool = True

    @property
    def is_intact(self) -> bool:
        return self.problem is None


async def verify_chain(
    repo: AuditRepository, key: bytes, mirror: AuditMirror
) -> AuditReport:
    """Recorre toda la auditoría y se detiene en el primer problema."""
    # Se lee antes: lo que se escriba mientras se comprueba no debe parecer que falta.
    copied = await asyncio.to_thread(mirror.seals)
    has_mirror = bool(copied)
    last_id, seal, checked = 0, FIRST_SEAL, 0
    if checkpoint := await repo.get_checkpoint():
        last_id, seal, proof = checkpoint
        if not hmac.compare_digest(proof, compute_checkpoint_proof(key, last_id, seal)):
            return AuditReport(0, AuditProblem.CHECKPOINT)

    expired_id = last_id
    while rows := await repo.get_page(last_id, _PAGE_ROWS):
        for row in rows:
            if row.id != last_id + 1:
                return AuditReport(checked, AuditProblem.MISSING, last_id + 1)
            is_next = hmac.compare_digest(row.previous_seal, seal)
            if not is_next or not hmac.compare_digest(row.seal, compute_seal(key, row)):
                return AuditReport(checked, AuditProblem.CHANGED, row.id)
            # Una fila nueva ocupó el número de otra que se borró.
            if not hmac.compare_digest(copied.pop(row.id, row.seal), row.seal):
                return AuditReport(checked, AuditProblem.NEWEST_MISSING, row.id)
            last_id, seal, checked = row.id, row.seal, checked + 1
        # Son miles de sellos: se deja pasar a lo demás entre página y página.
        await asyncio.sleep(0)

    if missing := [row_id for row_id in copied if row_id > expired_id]:
        return AuditReport(checked, AuditProblem.NEWEST_MISSING, min(missing))
    return AuditReport(checked, has_mirror=has_mirror)
