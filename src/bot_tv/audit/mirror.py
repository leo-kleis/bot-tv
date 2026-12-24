"""Copia de la auditoría fuera de la base, en la carpeta protegida.

La cadena de sellos no nota que falten las filas más nuevas: esta copia sí.
"""

from __future__ import annotations

import json
import os
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from pathlib import Path

from bot_tv.audit.seal import AuditRow

_PATTERN = "????-??-??.jsonl"
# Dos filas distintas copiadas con el mismo número: ningún sello real es igual a este.
_REPLACED = b""


class AuditMirror:
    """Un archivo por día, al que solo se le agrega."""

    def __init__(self, folder: Path) -> None:
        self._folder = folder

    def append(self, rows: Sequence[AuditRow]) -> None:
        """Agrega filas al archivo de su día."""
        self._folder.mkdir(parents=True, exist_ok=True)
        by_day: dict[str, list[str]] = {}
        for row in rows:
            by_day.setdefault(row.at.date().isoformat(), []).append(_to_line(row))
        for day, lines in by_day.items():
            with (self._folder / f"{day}.jsonl").open("ab+") as file:
                # Un corte de luz pudo dejar la última línea a medias.
                if file.tell():
                    file.seek(-1, os.SEEK_END)
                    if file.read(1) != b"\n":
                        file.write(b"\n")
                file.write("".join(lines).encode())

    def seals(self) -> dict[int, bytes]:
        """Número y sello de todas las filas copiadas."""
        seals: dict[int, bytes] = {}
        for path in self._folder.glob(_PATTERN):
            with path.open("rb") as file:
                for line in file:
                    try:
                        data = json.loads(line)
                        row_id, seal = int(data["id"]), bytes.fromhex(data["seal"])
                    except ValueError, KeyError, TypeError:
                        continue  # la línea que un corte dejó a medias
                    is_same = seals.get(row_id, seal) == seal
                    seals[row_id] = seal if is_same else _REPLACED
        return seals

    def remove_older_than(self, retention: timedelta) -> None:
        """Borra los archivos de días que ya vencieron completos."""
        limit = (datetime.now(UTC) - retention - timedelta(days=1)).date().isoformat()
        for path in self._folder.glob(_PATTERN):
            if path.stem < limit:
                path.unlink()


def _to_line(row: AuditRow) -> str:
    content = {
        "id": row.id,
        "at": row.at.isoformat(),
        "expires_at": row.expires_at.isoformat(),
        "account_number": row.account_number,
        "action": row.action,
        "target": row.target,
        "outcome": row.outcome,
        "started_id": row.started_id,
        "detail": row.detail,
        "origin": row.origin,
        "seal": row.seal.hex(),
    }
    return json.dumps(content, ensure_ascii=False) + "\n"
