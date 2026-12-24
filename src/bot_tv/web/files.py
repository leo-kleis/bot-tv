"""La interfaz compilada por Vite, tal como se entrega al navegador."""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from pathlib import Path

from starlette.requests import Request
from starlette.responses import FileResponse, PlainTextResponse, Response
from starlette.staticfiles import StaticFiles
from starlette.types import Scope

from bot_tv.utils.env import IS_PRODUCTION

DIST_DIR = Path(__file__).parent / "dist"
FRONTEND_MISSING_MSG = (
    "Falta compilar la interfaz. Ejecuta 'pnpm run build' y recarga la página."
)
_REVALIDATE_HEADERS = {"Cache-Control": "no-cache"}


def read_build() -> str:
    """Identifica la interfaz compilada: cambia cada vez que cambia algo en ella."""
    try:
        content = (DIST_DIR / "index.html").read_bytes()
    except OSError:
        return ""
    return hashlib.sha256(content).hexdigest()


class SmartCacheStaticFiles(StaticFiles):
    """Aplica caché inmutable a bundles con hash de Vite y control por entorno."""

    def __init__(self) -> None:
        super().__init__(directory=str(DIST_DIR), check_dir=False)

    async def get_response(self, path: str, scope: Scope) -> Response:
        response = await super().get_response(path, scope)
        norm_path = path.replace("\\", "/").lstrip("/")
        if norm_path.startswith("assets/"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif norm_path.startswith("icons/"):
            response.headers["Cache-Control"] = "public, max-age=604800, immutable"
        elif IS_PRODUCTION:
            response.headers["Cache-Control"] = (
                "public, max-age=3600, stale-while-revalidate=86400"
            )
        else:
            response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
            response.headers["Pragma"] = "no-cache"
            response.headers["Expires"] = "0"
        return response


def revalidated_file(filename: str) -> Callable[[Request], Response]:
    """Un archivo que el navegador siempre vuelve a consultar.

    Así no queda un index.html viejo que apunte a bundles borrados.
    """

    def handler(request: Request) -> Response:
        path = DIST_DIR / filename
        if not path.exists():
            return PlainTextResponse(FRONTEND_MISSING_MSG, status_code=503)
        return FileResponse(path, headers=_REVALIDATE_HEADERS)

    return handler
