"""Desde dónde viene una petición: qué nombres y qué sitios se aceptan."""

from __future__ import annotations

import ipaddress
from urllib.parse import urlparse

from starlette.datastructures import Headers
from starlette.types import Scope

from bot_tv.utils.env import CORS_ORIGINS, IS_DEV, WEB_HOST

ALLOWED_FETCH_SITES = frozenset({"same-origin", "none"})
VITE_DEV_PORT = 5173
_HOST_FORBIDDEN_CHARS = frozenset(" \t\r\n/@\\?#;,")
_CGNAT_NETWORK = ipaddress.ip_network("100.64.0.0/10")
LOCALHOST_HOSTNAMES = frozenset({"localhost", "127.0.0.1", "::1"})
_LOCAL_DOMAIN_SUFFIXES = (".local", ".lan", ".home", ".internal", ".ts.net")


def parse_host(raw_value: str) -> tuple[str, int | None] | None:
    """Valida sintácticamente una cabecera Host y retorna (hostname, puerto)."""
    value = raw_value.strip()
    if not value or any(ch in _HOST_FORBIDDEN_CHARS for ch in value):
        return None
    parsed = urlparse(f"http://{value}")
    if (
        parsed.username is not None
        or parsed.password is not None
        or parsed.path
        or parsed.query
        or parsed.fragment
        or not parsed.hostname
    ):
        return None
    try:
        port = parsed.port
    except ValueError:
        return None
    if port is not None and not (1 <= port <= 65535):
        return None
    return parsed.hostname.lower(), port


def _parse_origin_url(raw_origin: str) -> tuple[str, str, int | None] | None:
    """Parsea una cabecera Origin estrictamente; rechaza 'null' y formas inválidas."""
    origin = raw_origin.strip()
    if not origin or origin.lower() == "null":
        return None
    parsed = urlparse(origin)
    scheme = parsed.scheme.lower()
    if scheme not in {"http", "https"}:
        return None
    if (
        parsed.username is not None
        or parsed.password is not None
        or parsed.path not in {"", "/"}
        or parsed.query
        or parsed.fragment
        or not parsed.hostname
    ):
        return None
    try:
        port = parsed.port
    except ValueError:
        return None
    if port is not None and not (1 <= port <= 65535):
        return None
    return scheme, parsed.hostname.lower(), port


def _cors_origin_tuples(
    cors_origins: frozenset[str] | None = None,
) -> set[tuple[str, str, int]]:
    allowed: set[tuple[str, str, int]] = set()
    active_origins = CORS_ORIGINS if cors_origins is None else cors_origins
    for raw in active_origins:
        parsed = _parse_origin_url(raw)
        if parsed is None:
            continue
        scheme, hostname, port = parsed
        eff_port = port or (443 if scheme == "https" else 80)
        allowed.add((scheme, hostname, eff_port))
    return allowed


def _cors_hostnames(cors_origins: frozenset[str] | None = None) -> set[str]:
    hosts: set[str] = set()
    active_origins = CORS_ORIGINS if cors_origins is None else cors_origins
    for raw in active_origins:
        parsed = _parse_origin_url(raw)
        if parsed is not None:
            hosts.add(parsed[1])
    return hosts


def _is_local_or_lan_hostname(hostname: str) -> bool:
    norm = hostname.rstrip(".").lower()
    if not norm:
        return False
    if norm in LOCALHOST_HOSTNAMES:
        return True
    try:
        ip = ipaddress.ip_address(norm)
    except ValueError:
        return "." not in norm or norm.endswith(_LOCAL_DOMAIN_SUFFIXES)

    mapped = getattr(ip, "ipv4_mapped", None)
    target_ip = mapped if mapped is not None else ip
    return (
        target_ip.is_loopback
        or target_ip.is_private
        or target_ip.is_link_local
        or (target_ip.version == 4 and target_ip in _CGNAT_NETWORK)
    )


def _is_unspecified_ip(hostname: str) -> bool:
    try:
        return ipaddress.ip_address(hostname).is_unspecified
    except ValueError:
        return False


def is_valid_host_header(
    raw_host: str,
    scope: Scope | None = None,
    cors_origins: frozenset[str] | None = None,
) -> bool:
    """Valida Host sintácticamente y por origen permitido (sin proxy ciego)."""
    parsed = parse_host(raw_host)
    if parsed is None:
        return False
    hostname, _ = parsed

    if scope is not None:
        server = scope.get("server")
        if (
            isinstance(server, (tuple, list))
            and server
            and isinstance(server[0], str)
            and hostname == server[0].lower()
        ):
            return True

    if hostname in LOCALHOST_HOSTNAMES:
        return True
    if WEB_HOST and hostname == WEB_HOST.lower() and not _is_unspecified_ip(hostname):
        return True
    if hostname in _cors_hostnames(cors_origins):
        return True
    return _is_local_or_lan_hostname(hostname)


def is_allowed_request_origin(
    headers: Headers,
    scope: Scope,
    cors_origins: frozenset[str] | None = None,
) -> bool:
    """Valida Origin y Sec-Fetch-Site frente al Host real del servidor."""
    origin_values = headers.getlist("origin")
    if len(origin_values) > 1:
        return False

    origin = origin_values[0] if origin_values else None
    sec_fetch_site = headers.get("sec-fetch-site", "").strip().lower()

    parsed_origin: tuple[str, str, int | None] | None = None
    if origin is not None:
        parsed_origin = _parse_origin_url(origin)
        if parsed_origin is None:
            return False
        o_scheme, o_host, o_port = parsed_origin
        o_eff_port = o_port or (443 if o_scheme == "https" else 80)
        if (o_scheme, o_host, o_eff_port) in _cors_origin_tuples(cors_origins):
            return True
    else:
        o_scheme = ""
        o_host = ""
        o_port = None
        o_eff_port = 0

    if sec_fetch_site and sec_fetch_site not in ALLOWED_FETCH_SITES:
        allow_dev_vite_samesite = (
            IS_DEV
            and sec_fetch_site == "same-site"
            and parsed_origin is not None
            and o_port == VITE_DEV_PORT
            and _is_local_or_lan_hostname(o_host)
        )
        if not allow_dev_vite_samesite:
            return False

    if parsed_origin is None:
        return True

    host_values = headers.getlist("host")
    if len(host_values) != 1 or not is_valid_host_header(
        host_values[0], scope, cors_origins=cors_origins
    ):
        return False

    parsed_host = parse_host(host_values[0])
    if parsed_host is None:
        return False
    h_host, h_port = parsed_host

    req_scheme = str(scope.get("scheme", "http")).lower()
    req_is_https = req_scheme in {"https", "wss"}
    if req_is_https and o_scheme != "https":
        return False

    h_eff_port = h_port or (443 if req_is_https else 80)
    ports_match = h_eff_port == o_eff_port

    if o_host == h_host and ports_match:
        return True

    if IS_DEV and _is_local_or_lan_hostname(o_host):
        if o_port == VITE_DEV_PORT:
            return True
        if (
            o_host in LOCALHOST_HOSTNAMES
            and h_host in LOCALHOST_HOSTNAMES
            and ports_match
        ):
            return True

    return False
