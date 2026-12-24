"""Una ida a otro sitio, como Twitch o Google, atada al navegador que la pidió.

Viaja en una cookie cifrada y no en memoria: en la nube el servidor se apaga cuando
nadie lo usa, y puede reiniciarse mientras la persona está en el otro sitio.
"""

from __future__ import annotations

import hmac
import json
import secrets
import time
from collections.abc import Mapping
from typing import Any

from bot_tv.config import SealError, get_vault

ATTEMPT_LIFETIME_SECONDS = 600
_STATE_BYTES = 32


class AttemptExpiredError(Exception):
    """No está, venció o no la escribió esta app."""


def new_state() -> str:
    return secrets.token_urlsafe(_STATE_BYTES)


def is_same_state(given: str, expected: str) -> bool:
    """El retorno tiene que ser el de este intento, no uno armado por otro sitio."""
    return hmac.compare_digest(given.encode(), expected.encode())


def seal_attempt(purpose: str, content: Mapping[str, Any]) -> str:
    """Valor cifrado para la cookie."""
    dated = {**content, "created_at": time.time()}
    return get_vault().seal(purpose, (), json.dumps(dated))


def open_attempt(purpose: str, sealed: str) -> dict[str, Any]:
    """Lo que decía la cookie. Falla con `AttemptExpiredError`."""
    try:
        content = json.loads(get_vault().unseal(purpose, (), sealed))
        if time.time() - content.pop("created_at") > ATTEMPT_LIFETIME_SECONDS:
            raise AttemptExpiredError
    except SealError, ValueError, KeyError, TypeError:
        raise AttemptExpiredError from None
    return content
