"""Administración: solo para quien administra. Cada dirección lleva `owner_only`."""

from starlette.routing import Route

from bot_tv.web.api.admin import accounts, activity, alerts, logs, server

ADMIN_PATH = "/api/admin"


def admin_routes() -> list[Route]:
    """Lo que mira se pide con GET; lo que cambia algo, con POST."""
    readers = {
        "activity": activity.endpoint_find,
        "accounts": accounts.endpoint_list,
        "accounts/{number:int}": accounts.endpoint_get,
        "alerts": alerts.endpoint_list,
        "logs": logs.endpoint_read,
        "server": server.endpoint_get,
    }
    changes = {
        "activity/export": activity.endpoint_export,
        "activity/verify": activity.endpoint_verify,
        "accounts/invite": accounts.endpoint_invite,
        "accounts/{number:int}/close": accounts.endpoint_close_sessions,
        "accounts/{number:int}/suspend": accounts.endpoint_suspend,
        "accounts/{number:int}/restore": accounts.endpoint_restore,
        "alerts/{alert:int}/review": alerts.endpoint_review,
        "server/twitch": server.endpoint_change_twitch,
        "server/address": server.endpoint_change_address,
        "server/retention": server.endpoint_change_retention,
        "server/contact": server.endpoint_change_contact,
        "server/key-copy": server.endpoint_copy_key,
    }
    return [
        Route(f"{ADMIN_PATH}/{path}", endpoint, methods=[method])
        for method, endpoints in (("GET", readers), ("POST", changes))
        for path, endpoint in endpoints.items()
    ]
