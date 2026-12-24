"""Alertas por revisar."""

from __future__ import annotations

from typing import TYPE_CHECKING

from bot_tv.admin.alerts import describe_alert
from bot_tv.web.api.helpers import (
    NotFoundError,
    _ok,
    get_services,
    get_session,
    owner_only,
)

if TYPE_CHECKING:
    from starlette.requests import Request
    from starlette.responses import Response

_MAX_ALERTS = 100
REVIEWED_MSG = "Esa alerta ya se revisó."


@owner_only
async def endpoint_list(request: Request) -> Response:
    """Las que faltan, y a qué correo se avisan."""
    services = get_services(request)
    summaries = await services.admin.list_accounts()
    accounts = {item.account.number: item.account for item in summaries}
    pending = await services.alert_repo.get_pending(_MAX_ALERTS)
    items = []
    for alert in pending:
        who = accounts.get(alert.account_number or 0)
        title, text = describe_alert(alert, who)
        items.append(
            {
                "id": alert.id,
                "at": alert.at,
                "kind": alert.kind,
                "title": title,
                "text": text,
                "account_number": who.number if who else None,
            }
        )
    return _ok({"pending": items, "email": get_session(request).account.email})


@owner_only
async def endpoint_review(request: Request) -> Response:
    alert_id = request.path_params["alert"]
    if not await get_services(request).alert_repo.review(alert_id):
        raise NotFoundError(REVIEWED_MSG)
    return _ok()
