"""Registros técnicos del servidor."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import asdict
from typing import TYPE_CHECKING

from bot_tv.audit import Action
from bot_tv.web.api.admin.activity import note_visit
from bot_tv.web.api.helpers import _ok, get_services, owner_only

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

_PAGE_ROWS = 200
_LEVELS = {"warning": logging.WARNING, "error": logging.ERROR}


@owner_only
async def endpoint_read(request: Request) -> Response:
    """Los últimos, los que llegaron después de uno, o los anteriores a uno."""
    services, params = get_services(request), request.query_params
    note_visit(request, Action.VIEW_LOGS)
    level = _LEVELS.get(params.get("level", ""), logging.NOTSET)
    text = params.get("text", "").strip().lower()
    after, before = params.get("after", ""), params.get("before", "")
    if after.isdecimal():
        entries = services.logs.read_after(int(after), level, text, _PAGE_ROWS)
    else:
        entries = await asyncio.to_thread(
            services.logs.read_before,
            int(before) if before.isdecimal() else None,
            level,
            text,
            _PAGE_ROWS,
        )
    return _ok(
        {
            "entries": [
                {**asdict(e), "level": logging.getLevelName(e.level)} for e in entries
            ],
            "has_more": not after and len(entries) == _PAGE_ROWS,
            "days": services.settings.log_retention.days,
        }
    )
