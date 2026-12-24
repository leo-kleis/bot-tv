"""La puerta de la app: decide qué pasa y qué no, antes que cualquier otra cosa.

Está cerrada por defecto. Una dirección nueva exige una sesión sin que nadie tenga que
acordarse, y lo que se puede ver sin entrar está en las tres listas de abajo.
"""

from __future__ import annotations

import ipaddress
from typing import TYPE_CHECKING
from urllib.parse import quote

from starlette.datastructures import Headers, MutableHeaders
from starlette.requests import HTTPConnection
from starlette.responses import (
    JSONResponse,
    PlainTextResponse,
    RedirectResponse,
    Response,
)
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from bot_tv.accounts import (
    SESSION_LIFETIME,
    KeyKind,
    KeyMaker,
    Session,
    Visitor,
    describe_device,
)
from bot_tv.accounts.notices import (
    CLOSE_DEVICE_PATH,
    INVITE_PATH,
    RESET_PATH,
    SIGN_IN_PATH,
    VERIFY_PATH,
)
from bot_tv.utils.env import CORS_ORIGINS, IS_PRODUCTION
from bot_tv.web.origin import (
    LOCALHOST_HOSTNAMES,
    is_allowed_request_origin,
    is_valid_host_header,
    parse_host,
)

if TYPE_CHECKING:
    from bot_tv.accounts import OpenedKeys
    from bot_tv.services import Services

CALLBACK_PATH = "/api/auth/twitch/callback"
GOOGLE_CALLBACK_PATH = "/api/auth/google/callback"
SESSION_PATH = "/api/session"
INSTALL_PATH = "/instalar"
INSTALL_API_PATH = "/api/install"
HEALTH_PATH = "/api/health"
PRIVACY_PATH = "/privacidad"
PRIVACY_API_PATH = "/api/privacy"
RETURN_PARAM = "volver"
EXPIRED_PARAM = "vencida"

# Pantallas para quien todavía no entra.
_PUBLIC_PAGES = frozenset(
    {
        SIGN_IN_PATH,
        INVITE_PATH,
        VERIFY_PATH,
        RESET_PATH,
        CLOSE_DEVICE_PATH,
        PRIVACY_PATH,
    }
)
# La app compilada, sin datos de nadie: hace falta para mostrar esas pantallas.
_PUBLIC_FILES = frozenset({"/manifest.json", "/sw.js", "/favicon.ico"})
_PUBLIC_FILES_PREFIX = "/static/"
_PUBLIC_API = frozenset(
    {
        ("GET", HEALTH_PATH),
        ("GET", SESSION_PATH),
        ("GET", PRIVACY_API_PATH),
        # Los retornos comprueban el intento, que va cifrado en una cookie.
        ("GET", CALLBACK_PATH),
        ("GET", GOOGLE_CALLBACK_PATH),
        ("POST", f"{SESSION_PATH}/password"),
        ("POST", f"{SESSION_PATH}/code"),
        ("POST", f"{SESSION_PATH}/twitch"),
        ("POST", f"{SESSION_PATH}/passkey/start"),
        ("POST", f"{SESSION_PATH}/passkey"),
        ("POST", f"{SESSION_PATH}/recover"),
        ("POST", f"{SESSION_PATH}/reset"),
        ("POST", f"{SESSION_PATH}/invitation"),
        ("POST", f"{SESSION_PATH}/register"),
        ("POST", f"{SESSION_PATH}/verify"),
        ("POST", f"{SESSION_PATH}/close-device"),
    }
)

_READING_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
_SECURE_SCHEMES = frozenset({"https", "wss"})
# Con este prefijo el navegador exige HTTPS y no deja que otro nombre la reemplace.
_SECURE_PREFIX = "__Host-"
_SESSION_COOKIE = "bot_tv_session"
_BROWSER_COOKIE = "bot_tv_browser"
_INSTALL_COOKIE = "bot_tv_install"
# Twitch pide que ninguna dure más de 13 meses.
_BROWSER_COOKIE_SECONDS = 390 * 24 * 60 * 60
_SESSION_KEY = "bot_tv.session"
WS_CLOSED_SESSION_CODE = 4401

INVALID_HOST_MSG = "Esta dirección no es de la app."
HTTPS_MSG = (
    "Abre la app con https://. Sin eso, cualquiera en tu red podría leer tu "
    "contraseña. Solo localhost funciona con http://."
)
CROSS_ORIGIN_MSG = "Otro sitio intentó hacer algo en tu nombre: no se hizo."
NO_SESSION_MSG = "Entra con tu cuenta."

CSP_HEADER = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob: https://static-cdn.jtvnw.net https://*.jtvnw.net "
    "https://cdn.frankerfacez.com https://cdn.betterttv.net; "
    "connect-src 'self' ws: wss: https://api.frankerfacez.com "
    "https://api.betterttv.net; "
    "font-src 'self' data:; "
    "frame-src https://player.twitch.tv; "
    "frame-ancestors 'none'; "
    "form-action 'self'; "
    "object-src 'none'; "
    "base-uri 'self';"
)


class Gate:
    """Comprueba el nombre, HTTPS, el sitio de origen y la sesión, en ese orden."""

    def __init__(self, app: ASGIApp, services: Services) -> None:
        self._app = app
        self._services = services

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            await self._http(scope, receive, send)
        elif scope["type"] == "websocket":
            await self._websocket(scope, receive, send)
        else:
            await self._app(scope, receive, send)

    async def _http(self, scope: Scope, receive: Receive, send: Send) -> None:
        async def send_protected(message: Message) -> None:
            protect_response(message, scope)
            await send(message)

        method, path = scope["method"], scope["path"]
        if refusal := refuse(scope, self._services.settings.public_url):
            await refusal(scope, receive, send_protected)
            return
        is_public = _is_public(method, path)
        # Los archivos no necesitan saber quién los pide.
        if not is_public or path.startswith("/api/"):
            scope[_SESSION_KEY] = await self._find_session(scope)
        if is_public or scope[_SESSION_KEY] is not None:
            await self._app(scope, receive, send_protected)
            return
        response = _ask_to_sign_in(scope)
        await response(scope, receive, send_protected)

    async def _websocket(self, scope: Scope, receive: Receive, send: Send) -> None:
        refusal = refuse(scope, self._services.settings.public_url)
        if refusal is None:
            scope[_SESSION_KEY] = await self._find_session(scope)
        if refusal or scope[_SESSION_KEY] is None:
            # Antes de aceptar, esto rechaza la conexión.
            await receive()
            await send({"type": "websocket.close", "code": WS_CLOSED_SESSION_CODE})
            return
        await self._app(scope, receive, send)

    async def _find_session(self, scope: Scope) -> Session | None:
        return await self._services.sessions.find(read_session_key(scope))


def refuse(scope: Scope, public_url: str | None) -> Response | None:
    """Por qué no se atiende una petición, venga de quien venga. None si está bien."""
    headers = Headers(scope=scope)
    origins = CORS_ORIGINS | {public_url} if public_url else CORS_ORIGINS
    hosts = headers.getlist("host")
    if len(hosts) != 1 or not is_valid_host_header(hosts[0], scope, origins):
        return _refusal(scope, 400, INVALID_HOST_MSG, "invalid_host")
    is_secure = scope.get("scheme") in _SECURE_SCHEMES or is_local(scope)
    if not is_secure and scope["path"] != HEALTH_PATH:
        return _refusal(scope, 403, HTTPS_MSG, "https_required")
    # Una conexión en vivo no cambia nada al abrirse, pero deja leer.
    is_reading = scope.get("method") in _READING_METHODS
    if not is_reading and not is_allowed_request_origin(headers, scope, origins):
        return _refusal(scope, 403, CROSS_ORIGIN_MSG, "cross_origin")
    return None


def _refusal(scope: Scope, status: int, message: str, code: str) -> Response:
    if scope["path"].startswith("/api/"):
        return JSONResponse({"ok": False, "error": message, "code": code}, status)
    return PlainTextResponse(message, status)


def is_local(scope: Scope) -> bool:
    """La app se abrió en este mismo equipo, donde nadie puede escuchar."""
    host = parse_host(Headers(scope=scope).get("host", ""))
    return host is not None and host[0] in LOCALHOST_HOSTNAMES


def is_same_machine(scope: Scope) -> bool:
    """Quien pide está en este equipo. El nombre solo no lo dice: lo escribe él."""
    client = scope.get("client")
    if client is None or not is_local(scope):
        return False
    try:
        return ipaddress.ip_address(client[0]).is_loopback
    except ValueError:
        return False


def _is_public(method: str, path: str) -> bool:
    reading = "GET" if method == "HEAD" else method
    if path.startswith("/api/"):
        return (reading, path) in _PUBLIC_API
    if reading != "GET":
        return False
    return (
        path in _PUBLIC_PAGES
        or path in _PUBLIC_FILES
        or path.startswith(_PUBLIC_FILES_PREFIX)
    )


def _ask_to_sign_in(scope: Scope) -> Response:
    path = scope["path"]
    if path.startswith("/api/") or scope["method"] not in _READING_METHODS:
        content = {"ok": False, "error": NO_SESSION_MSG, "code": "no_session"}
        return JSONResponse(content, 401)
    # Con dos barras, el navegador lo leería como otro sitio.
    is_view = path != "/" and not path.startswith("//")
    query = f"?{RETURN_PARAM}={quote(path)}" if is_view else ""
    if read_session_key(scope):
        query += f"{'&' if query else '?'}{EXPIRED_PARAM}=1"
    return RedirectResponse(SIGN_IN_PATH + query, 303, {"Cache-Control": "no-store"})


def protect_response(message: Message, scope: Scope) -> None:
    """Agrega a una respuesta las cabeceras que limitan lo que puede hacer la página."""
    if message["type"] != "http.response.start":
        return
    headers = MutableHeaders(scope=message)
    headers["X-Content-Type-Options"] = "nosniff"
    headers["X-Frame-Options"] = "DENY"
    headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    headers["Content-Security-Policy"] = CSP_HEADER
    headers["Cross-Origin-Opener-Policy"] = "same-origin"
    headers["Cross-Origin-Resource-Policy"] = "same-origin"
    headers["Permissions-Policy"] = "camera=(), geolocation=(), microphone=()"
    if IS_PRODUCTION:
        headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if scope["path"].startswith("/api/"):
        # Que los datos de una cuenta no queden en el equipo después de salir.
        headers.setdefault("Cache-Control", "no-store")


# ── Quién pide ─────────────────────────────────────────────────────────────


def get_session(connection: HTTPConnection) -> Session:
    """La sesión de quien pide. Solo falta en las direcciones públicas."""
    session = find_session(connection)
    if session is None:
        raise RuntimeError("Esta dirección es pública: aquí puede no haber sesión.")
    return session


def find_session(connection: HTTPConnection) -> Session | None:
    return connection.scope.get(_SESSION_KEY)


def get_visitor(connection: HTTPConnection, services: Services) -> Visitor:
    """Desde dónde se pide, haya entrado o no."""
    return visitor_of(connection, services.keys)


def visitor_of(connection: HTTPConnection, keys: KeyMaker) -> Visitor:
    cookie = connection.cookies.get(_cookie_name(_BROWSER_COOKIE, connection.scope))
    return Visitor(
        address=connection.client.host if connection.client else "",
        device=describe_device(connection.headers.get("user-agent", "")),
        browser=keys.read(KeyKind.BROWSER, cookie),
    )


# ── Cookies ────────────────────────────────────────────────────────────────


def _cookie_name(name: str, scope: Scope) -> str:
    # Safari no acepta cookies seguras en http://localhost.
    return _SECURE_PREFIX + name if scope.get("scheme") in _SECURE_SCHEMES else name


def read_session_key(scope: Scope) -> str | None:
    return HTTPConnection(scope).cookies.get(_cookie_name(_SESSION_COOKIE, scope))


def install_cookie(scope: Scope) -> str:
    """Nombre de la cookie de quien está instalando."""
    return _cookie_name(_INSTALL_COOKIE, scope)


def save_keys(response: Response, scope: Scope, opened: OpenedKeys) -> None:
    """Deja la entrada en el navegador. Ningún script puede leer estas cookies."""
    lifetime = int(SESSION_LIFETIME.total_seconds())
    session_name = _cookie_name(_SESSION_COOKIE, scope)
    set_cookie(response, scope, session_name, opened.session_key, lifetime)
    if key := opened.browser_key:
        browser_name = _cookie_name(_BROWSER_COOKIE, scope)
        set_cookie(response, scope, browser_name, key, _BROWSER_COOKIE_SECONDS)


def forget_session(response: Response, scope: Scope) -> None:
    set_cookie(response, scope, _cookie_name(_SESSION_COOKIE, scope), "", 0)


def set_cookie(
    response: Response, scope: Scope, name: str, value: str, max_age: int
) -> None:
    """Una cookie que ningún script puede leer y que no viaja a otros sitios."""
    response.set_cookie(
        name,
        value,
        max_age=max_age,
        path="/",
        httponly=True,
        secure=scope.get("scheme") in _SECURE_SCHEMES,
        # Con "strict" no llegaría al volver de Twitch ni al abrir un enlace del correo.
        samesite="lax",
    )
