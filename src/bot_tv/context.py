"""De quién son los datos con que se trabaja."""

from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID


@dataclass(frozen=True, slots=True)
class AccountContext:
    """Una cuenta de la app y su canal. Salen de la sesión, nunca del navegador."""

    account_id: UUID
    channel_id: str
