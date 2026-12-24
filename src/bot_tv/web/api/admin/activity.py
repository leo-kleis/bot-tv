"""Actividad: qué hizo cada cuenta, desde dónde y cómo terminó."""

from __future__ import annotations

from dataclasses import asdict
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from starlette.responses import JSONResponse, Response, StreamingResponse

from bot_tv.accounts import require_confirmed
from bot_tv.audit import Action, AuditEvent, Category, Outcome
from bot_tv.audit.labels import CATEGORY_LABELS
from bot_tv.database.repositories import ActivityFilter
from bot_tv.web.api.helpers import (
    _get_str,
    _ok,
    _parse_body,
    _parse_int_param,
    get_actor,
    get_services,
    owner_only,
)
from bot_tv.web.gate import get_session

if TYPE_CHECKING:
    from collections.abc import Mapping
    from uuid import UUID

    from starlette.requests import Request

    from bot_tv.accounts import AppAccount
    from bot_tv.admin.alerts import Checked

_PAGE_ROWS = 50
_MAX_PAGE_ROWS = 200
# "Rechazado" junta lo que se negó con lo que falló: las dos son para mirar.
_OUTCOMES = {
    "done": (Outcome.DONE,),
    "refused": (Outcome.REFUSED, Outcome.FAILED, Outcome.STARTED),
}
_EXPORT_FILE = "bot-tv-actividad.csv"
# Mirar varias veces seguidas es una sola visita.
_VISIT = timedelta(minutes=10)
_visits: dict[tuple[UUID, Action, str | None], datetime] = {}


def note_visit(request: Request, action: Action, target: str | None = None) -> None:
    """Mirar también queda anotado: una vez por visita, no por cada filtro."""
    now, session = datetime.now(UTC), get_session(request)
    for key, seen in tuple(_visits.items()):
        if now - seen > _VISIT:
            del _visits[key]
    key = (session.id, action, target)
    if key not in _visits:
        _visits[key] = now
        audit = get_services(request).audit
        audit.enqueue(AuditEvent(get_actor(request), action, target=target))


def _read_filter(values: Mapping[str, str]) -> tuple[ActivityFilter, str]:
    account, group = values.get("account", ""), values.get("group", "")
    chosen = ActivityFilter(
        account_number=int(account) if account.isdecimal() else None,
        category=group if group in set(Category) else None,
        outcomes=_OUTCOMES.get(values.get("outcome", ""), ()),
    )
    return chosen, values.get("text", "").strip().lower()


async def _get_accounts(request: Request) -> dict[int, AppAccount]:
    summaries = await get_services(request).admin.list_accounts()
    return {item.account.number: item.account for item in summaries}


@owner_only
async def endpoint_find(request: Request) -> Response:
    services, params = get_services(request), request.query_params
    chosen, text = _read_filter(params)
    limit = _parse_int_param(request, "limit", _PAGE_ROWS, max_val=_MAX_PAGE_ROWS)
    if isinstance(limit, JSONResponse):
        return limit
    before = params.get("before", "")
    before_id = int(before) if before.isdecimal() else None
    if before_id is None:
        note_visit(request, Action.VIEW_ACTIVITY, params.get("account") or None)
    rows, has_more = await services.activity.find(
        chosen, text, before_id, limit, await _get_accounts(request)
    )
    return _ok(
        {
            "rows": [asdict(row) for row in rows],
            "has_more": has_more,
            # Con un texto habría que abrir todas: no se cuenta.
            "total": None if text else await services.activity.count(chosen),
            "groups": [{"id": c, "name": name} for c, name in CATEGORY_LABELS.items()],
            "check": _describe_check(services.alerts.last_check),
        }
    )


def _describe_check(checked: Checked | None) -> dict[str, object] | None:
    if checked is None:
        return None
    return {
        "at": checked.at,
        "checked": checked.report.checked,
        "problem": checked.report.problem,
        "row_id": checked.report.row_id,
    }


@owner_only
async def endpoint_verify(request: Request) -> Response:
    """Recorre toda la auditoría ahora."""
    services = get_services(request)
    checked = await services.alerts.check_audit()
    services.audit.enqueue(
        AuditEvent(
            get_actor(request),
            Action.VERIFY_AUDIT,
            detail={
                "checked": checked.report.checked,
                "problem": checked.report.problem,
            },
        )
    )
    return _ok(_describe_check(checked))


@owner_only
async def endpoint_export(request: Request) -> Response:
    """Lo que muestran los filtros, para una planilla."""
    services = get_services(request)
    require_confirmed(get_session(request))
    body = await _parse_body(request)
    names = ("account", "group", "outcome", "text", "zone")
    values = {name: _get_str(body, name) for name in names}
    chosen, text = _read_filter(values)
    await services.audit.record(
        AuditEvent(
            get_actor(request),
            Action.EXPORT_ACTIVITY,
            detail={k: v for k, v in values.items() if v and k != "zone"},
        )
    )
    return StreamingResponse(
        services.activity.export(
            chosen, text, await _get_accounts(request), _read_zone(values["zone"])
        ),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{_EXPORT_FILE}"',
            "Cache-Control": "no-store",
        },
    )


def _read_zone(name: str) -> ZoneInfo | None:
    """La del navegador, para que las horas digan lo mismo que la pantalla."""
    try:
        return ZoneInfo(name) if name else None
    except ZoneInfoNotFoundError, ValueError, OSError:
        return None
