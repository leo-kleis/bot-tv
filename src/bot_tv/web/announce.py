"""Un nombre fijo en la red local, sea cual sea el PC que tenga abierta la app."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import socket
from collections.abc import AsyncGenerator

from zeroconf import AddressResolver, Error, IPVersion
from zeroconf.asyncio import AsyncServiceInfo, AsyncZeroconf

LOGGER = logging.getLogger(__name__)

LOCAL_NAME = "bot-tv.local"
_SERVICE_TYPE = "_https._tcp.local."
# Quien ya respondió hace un momento espera un segundo o más para repetirlo.
_ASK_MILLISECONDS = 3000


def _find_address() -> str:
    """La dirección de este PC en su red. No envía nada: solo mira por dónde saldría."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.connect(("192.0.2.1", 9))  # reservada para documentación
        return probe.getsockname()[0]


async def _find_other_pc(network: AsyncZeroconf, address: str) -> str | None:
    """La dirección de otro PC que ya responde por el nombre."""
    resolver = AddressResolver(f"{LOCAL_NAME}.")
    await resolver.async_request(network.zeroconf, _ASK_MILLISECONDS)
    others = (found for found in resolver.parsed_addresses() if found != address)
    return next(others, None)


async def _announce(port: int) -> None:
    """Responde por `LOCAL_NAME` hasta que se cancele."""
    address = _find_address()
    async with AsyncZeroconf(
        interfaces=[address], ip_version=IPVersion.V4Only
    ) as network:
        if other := await _find_other_pc(network, address):
            LOGGER.warning(
                "El PC %s ya tiene la app abierta en %s. Ciérrala ahí y vuelve a "
                "abrir esta: con dos a la vez, el bot responde doble.",
                other,
                LOCAL_NAME,
            )
            return
        service = AsyncServiceInfo(
            _SERVICE_TYPE,
            f"bot-tv.{_SERVICE_TYPE}",
            port=port,
            parsed_addresses=[address],
            server=f"{LOCAL_NAME}.",
        )
        await (await network.async_register_service(service))
        LOGGER.info("En tu red local: https://%s:%d", LOCAL_NAME, port)
        try:
            await asyncio.Event().wait()
        finally:
            await network.async_unregister_all_services()


async def _try_to_announce(port: int) -> None:
    try:
        await _announce(port)
    except (OSError, Error) as e:
        LOGGER.warning("Sin el nombre %s en la red local: %s", LOCAL_NAME, e)


@contextlib.asynccontextmanager
async def announced(port: int) -> AsyncGenerator[None]:
    """Mientras dure, la app se abre con `LOCAL_NAME`. Si no se puede, abre igual."""
    task = asyncio.create_task(_try_to_announce(port))
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
