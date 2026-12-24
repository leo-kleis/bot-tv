"""Límite de intentos: cada fallo seguido hace esperar más."""

from __future__ import annotations

import hmac
import ipaddress
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import TYPE_CHECKING

from bot_tv.config import Vault

if TYPE_CHECKING:
    from bot_tv.database.repositories.throttle_repo import ThrottleRepository

# Los fallos se olvidan después de este tiempo sin otro.
FORGET_AFTER = timedelta(hours=24)
_IPV6_NETWORK_BITS = 64


class Counter(StrEnum):
    """Qué se cuenta. Un equipo conocido se cuenta aparte: así, quien falle a propósito
    con el correo de otra persona no la deja fuera."""

    ACCOUNT = "account"
    DEVICE = "device"
    ADDRESS = "address"
    RECOVERY = "recovery"
    PASSKEY = "passkey"


# Intentos seguidos antes de la primera espera.
_FREE_ATTEMPTS = {
    Counter.ACCOUNT: 5,
    Counter.DEVICE: 5,
    Counter.ADDRESS: 20,
    Counter.RECOVERY: 3,
    Counter.PASSKEY: 20,
}
# Los que cuentan por dirección.
_BY_ADDRESS = frozenset({Counter.ADDRESS, Counter.PASSKEY})

type Counted = tuple[Counter, str]


class Throttle:
    """Cuenta intentos y dice hasta cuándo esperar."""

    def __init__(self, repo: ThrottleRepository, vault: Vault) -> None:
        self._repo = repo
        self._key = vault.derive_key("sign-in-throttle")
        # Lo que está en espera se rechaza sin preguntarle a la base.
        self._blocked: dict[bytes, datetime] = {}
        self._noted: set[datetime] = set()

    async def reserve(self, *counted: Counted) -> datetime | None:
        """Cuenta un intento antes de hacerlo. Si hay que esperar, dice hasta cuándo.

        Se cuenta antes y no después: varios a la vez no deben pasarse del límite.
        """
        if until := self.waits_until(*counted):
            return until
        keys = {self._hide(item): _FREE_ATTEMPTS[item[0]] for item in counted}
        blocked = await self._repo.reserve(keys, FORGET_AFTER)
        self._blocked |= blocked
        return max(blocked.values(), default=None)

    def waits_until(self, *counted: Counted) -> datetime | None:
        """Hasta cuándo esperar, según lo que ya se sabe. No cuenta nada."""
        now = datetime.now(UTC)
        self._blocked = {k: until for k, until in self._blocked.items() if until > now}
        waits = [self._blocked.get(self._hide(item)) for item in counted]
        return max((until for until in waits if until), default=None)

    def is_new_wait(self, until: datetime) -> bool:
        """Si es la primera vez que se rechaza a alguien por esta espera.

        La auditoría anota cada espera y no cada petición: si no, insistir sin parar la
        llenaría.
        """
        now = datetime.now(UTC)
        self._noted = {noted for noted in self._noted if noted > now}
        if until in self._noted:
            return False
        self._noted.add(until)
        return True

    async def succeed(self, *counted: Counted) -> None:
        """El intento resultó. A la dirección solo se le descuenta este: quien tenga una
        cuenta propia no debe poder borrar sus fallos con las ajenas."""
        keys = {item[0]: self._hide(item) for item in counted}
        address = keys.pop(Counter.ADDRESS, None)
        await self._repo.succeed(list(keys.values()), address)

    async def forget(self, *counted: Counted) -> None:
        """Olvida todos los fallos, por ejemplo al cambiar la contraseña."""
        keys = [self._hide(item) for item in counted]
        for key in keys:
            self._blocked.pop(key, None)
        await self._repo.succeed(keys, None)

    def _hide(self, item: Counted) -> bytes:
        counter, value = item
        if counter in _BY_ADDRESS:
            value = _network_of(value)
        message = f"{counter}\x00{value.casefold()}".encode()
        return hmac.digest(self._key, message, "sha256")


def _network_of(address: str) -> str:
    """En IPv6, una misma casa tiene millones de direcciones: se cuenta su red."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    if ip.version == 4:
        return str(ip)
    if ip.ipv4_mapped:
        return str(ip.ipv4_mapped)
    return str(ipaddress.ip_network((ip, _IPV6_NETWORK_BITS), strict=False))
