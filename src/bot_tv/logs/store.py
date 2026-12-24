"""Guarda lo que la app escribe en su terminal, para leerlo desde Administración."""

from __future__ import annotations

import json
import logging
import time
from collections import deque
from collections.abc import Callable
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

from bot_tv.utils.security import redact_secrets

_PATTERN = "????-??-??.jsonl"
_IN_MEMORY = 2000
_MAX_TEXT = 4000
# Una línea por petición: esconderían lo demás, y leer los registros agregaría más.
_IGNORED = frozenset({"uvicorn.access"})
_APP_PREFIX = "bot_tv."


@dataclass(frozen=True, slots=True)
class LogEntry:
    # Crece siempre: sirve para pedir "desde aquí".
    id: int
    at: str
    level: int
    module: str
    text: str


class LogStore(logging.Handler):
    """Recibe los registros. Las claves llegan ya ocultas al archivo."""

    def __init__(self, folder: Path, get_retention: Callable[[], timedelta]) -> None:
        super().__init__()
        self._folder = folder
        self._get_retention = get_retention
        self._recent: deque[LogEntry] = deque(maxlen=_IN_MEMORY)
        self._last_id = 0
        self._purged_on = ""

    def start(self) -> None:
        logging.getLogger().addHandler(self)

    def stop(self) -> None:
        logging.getLogger().removeHandler(self)

    def emit(self, record: logging.LogRecord) -> None:
        if record.name in _IGNORED:
            return
        try:
            entry = self._to_entry(record)
            self._recent.append(entry)
            self._write(entry)
        except Exception:
            self.handleError(record)

    def _to_entry(self, record: logging.LogRecord) -> LogEntry:
        text = record.getMessage()
        if record.exc_info:
            text += "\n" + logging.Formatter().formatException(record.exc_info)
        self._last_id = max(self._last_id + 1, time.time_ns() // 1000)
        return LogEntry(
            id=self._last_id,
            at=datetime.fromtimestamp(record.created, UTC).isoformat(),
            level=record.levelno,
            module=record.name.removeprefix(_APP_PREFIX),
            text=redact_secrets(text)[:_MAX_TEXT],
        )

    def _write(self, entry: LogEntry) -> None:
        day = entry.at[:10]
        if day != self._purged_on:
            self._folder.mkdir(parents=True, exist_ok=True)
            self._purge()
            self._purged_on = day
        line = json.dumps(asdict(entry), ensure_ascii=False) + "\n"
        with (self._folder / f"{day}.jsonl").open("a", encoding="utf-8") as file:
            file.write(line)

    def _purge(self) -> None:
        limit = (datetime.now(UTC) - self._get_retention()).date().isoformat()
        for path in self._folder.glob(_PATTERN):
            if path.stem < limit:
                path.unlink(missing_ok=True)

    def read_after(
        self, after: int, level: int, text: str, limit: int
    ) -> list[LogEntry]:
        """Lo que llegó después de uno, del más nuevo al más antiguo."""
        entries = list(self._recent)
        found = [e for e in entries if e.id > after and _fits(e, level, text)]
        return found[::-1][:limit]

    def read_before(
        self, before: int | None, level: int, text: str, limit: int
    ) -> list[LogEntry]:
        """Hacia atrás en los archivos. Lee del disco: va en un hilo aparte."""
        found: list[LogEntry] = []
        for path in sorted(self._folder.glob(_PATTERN), reverse=True):
            for line in reversed(_read_lines(path)):
                try:
                    entry = LogEntry(**json.loads(line))
                except ValueError, TypeError:
                    continue  # la línea que un corte dejó a medias
                if before is not None and entry.id >= before:
                    continue
                if _fits(entry, level, text):
                    found.append(entry)
                    if len(found) == limit:
                        return found
        return found


def _read_lines(path: Path) -> list[str]:
    try:
        return path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []


def _fits(entry: LogEntry, level: int, text: str) -> bool:
    return entry.level >= level and (
        not text or text in f"{entry.module} {entry.text}".lower()
    )
