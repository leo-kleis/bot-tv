"""Un solo PC de la red local con la app abierta, y la IP fija que comparten."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import shutil
import socket
from collections.abc import AsyncGenerator

from zeroconf import (
    Error,
    IPVersion,
    NonUniqueNameException,
)
from zeroconf.asyncio import AsyncServiceInfo, AsyncZeroconf

LOGGER = logging.getLogger(__name__)

# La tarea de Windows que crea `extra/fixed_ip.ps1`.
_IP_TASK = "bot-tv-ip"
_SERVICE_TYPE = "_bot-tv._tcp.local."
_SERVICE_NAME = f"bot-tv.{_SERVICE_TYPE}"
# Quien ya respondió hace un momento espera un segundo o más para repetirlo.
_ASK_MILLISECONDS = 3000


class OtherServerError(Exception):
    """Otro PC de la red ya tiene la app abierta."""

    def __init__(self, address: str | None = None) -> None:
        where = f"El PC {address}" if address else "Otro PC"
        super().__init__(
            f"{where} ya tiene la app abierta. Ciérrala ahí y vuelve a abrir esta: "
            "con dos a la vez, el bot responde doble."
        )


def _find_address() -> str:
    """La dirección de este PC en su red. No envía nada: solo mira por dónde saldría."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.connect(("192.0.2.1", 9))  # reservada para documentación
        return probe.getsockname()[0]


async def _find_other_pc(network: AsyncZeroconf, address: str) -> str | None:
    """La dirección de otro PC que ya tiene la app abierta."""
    service = AsyncServiceInfo(_SERVICE_TYPE, _SERVICE_NAME)
    await service.async_request(network.zeroconf, _ASK_MILLISECONDS)
    others = (found for found in service.parsed_addresses() if found != address)
    return next(others, None)


async def _take_fixed_ip() -> None:
    """Toma la IP fija, si este PC la tiene preparada. La suelta sola al cerrar."""
    program = shutil.which("schtasks")
    if program is None:
        return
    process = await asyncio.create_subprocess_exec(
        *(program, "/run", "/tn", _IP_TASK),
        stdin=asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.DEVNULL,
    )
    if await process.wait() == 0:
        LOGGER.info("Tomando la IP fija de la red local.")


async def _announce(stack: contextlib.AsyncExitStack, port: int) -> None:
    """Dice a la red que la app está abierta aquí, hasta que se cierre `stack`."""
    address = _find_address()
    network = await stack.enter_async_context(
        AsyncZeroconf(interfaces=[address], ip_version=IPVersion.V4Only)
    )
    if other := await _find_other_pc(network, address):
        raise OtherServerError(other)
    service = AsyncServiceInfo(
        _SERVICE_TYPE,
        _SERVICE_NAME,
        port=port,
        parsed_addresses=[address],
        server=f"bot-tv-{address.replace('.', '-')}.local.",
    )
    stack.push_async_callback(network.async_unregister_all_services)
    try:
        await (await network.async_register_service(service))
    except NonUniqueNameException:
        # El otro PC se abrió casi a la vez, después de preguntar.
        raise OtherServerError from None


@contextlib.asynccontextmanager
async def announced(port: int) -> AsyncGenerator[None]:
    """Mientras dure, ningún otro PC de la red abre la app. Toma la IP fija, si hay.

    Lanza `OtherServerError` si otro PC ya la tiene abierta.
    """
    async with contextlib.AsyncExitStack() as stack:
        try:
            await _announce(stack, port)
        except (OSError, Error) as e:
            LOGGER.warning("No se pudo ver si otro PC tiene la app abierta: %s", e)
        await _take_fixed_ip()
        yield
