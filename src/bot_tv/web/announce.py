"""Un nombre fijo en la red local, sea cual sea el PC que tenga abierta la app."""

from __future__ import annotations

import contextlib
import logging
import socket
from collections.abc import AsyncGenerator

from zeroconf import (
    AddressResolver,
    Error,
    IPVersion,
    NonUniqueNameException,
)
from zeroconf.asyncio import AsyncServiceInfo, AsyncZeroconf

LOGGER = logging.getLogger(__name__)

LOCAL_NAME = "bot-tv.local"
_SERVICE_TYPE = "_https._tcp.local."
# Quien ya respondió hace un momento espera un segundo o más para repetirlo.
_ASK_MILLISECONDS = 3000


class OtherServerError(Exception):
    """Otro PC de la red ya tiene la app abierta."""

    def __init__(self, address: str | None = None) -> None:
        where = f"El PC {address}" if address else "Otro PC"
        super().__init__(
            f"{where} ya tiene la app abierta en {LOCAL_NAME}. Ciérrala ahí y vuelve "
            "a abrir esta: con dos a la vez, el bot responde doble."
        )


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


async def _announce(stack: contextlib.AsyncExitStack, port: int) -> None:
    """Responde por `LOCAL_NAME` hasta que se cierre `stack`."""
    address = _find_address()
    network = await stack.enter_async_context(
        AsyncZeroconf(interfaces=[address], ip_version=IPVersion.V4Only)
    )
    if other := await _find_other_pc(network, address):
        raise OtherServerError(other)
    service = AsyncServiceInfo(
        _SERVICE_TYPE,
        f"bot-tv.{_SERVICE_TYPE}",
        port=port,
        parsed_addresses=[address],
        server=f"{LOCAL_NAME}.",
    )
    stack.push_async_callback(network.async_unregister_all_services)
    try:
        await (await network.async_register_service(service))
    except NonUniqueNameException:
        # El otro PC se abrió casi a la vez, después de preguntar por el nombre.
        raise OtherServerError from None
    LOGGER.info("En tu red local: https://%s:%d", LOCAL_NAME, port)


@contextlib.asynccontextmanager
async def announced(port: int) -> AsyncGenerator[None]:
    """Mientras dure, la app se abre con `LOCAL_NAME`. Si no se puede, abre igual.

    Lanza `OtherServerError` si otro PC ya responde por ese nombre.
    """
    async with contextlib.AsyncExitStack() as stack:
        try:
            await _announce(stack, port)
        except (OSError, Error) as e:
            LOGGER.warning("Sin el nombre %s en la red local: %s", LOCAL_NAME, e)
        yield
