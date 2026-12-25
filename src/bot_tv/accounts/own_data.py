"""El archivo con todo lo de una cuenta, para que se lo lleve."""

from __future__ import annotations

import json
import zipfile
from collections.abc import AsyncGenerator
from datetime import date, datetime
from itertools import chain
from typing import TYPE_CHECKING, Any

from bot_tv.audit import Action

if TYPE_CHECKING:
    from bot_tv.accounts.models import AppAccount
    from bot_tv.audit import AuditLog
    from bot_tv.database.repositories.own_data_repo import OwnDataRepository

_README = """Tus datos en bot-tv
====================

Cada archivo es una lista en formato JSON, que se abre con cualquier editor de texto y
lo leen casi todos los programas. Las fechas están en hora universal (UTC).

cuenta/datos.json                 Tu correo, tus refuerzos y tus preferencias
cuenta/canales.json               Los canales de Twitch que demostraste que son tuyos
cuenta/twitch.json                Las cuentas de Twitch vinculadas y sus permisos
cuenta/dispositivos.json          Los navegadores desde los que entraste
cuenta/sesiones.json              Las sesiones abiertas
cuenta/llaves.json                El nombre de tus llaves de acceso
cuenta/claves-de-servicios.json   Qué claves guardaste, sin la clave
cuenta/enlaces-enviados.json      Los enlaces y códigos que se enviaron a tu correo
cuenta/uso-del-agente.json        Cuándo usaste el agente, y con qué modelo
actividad.json                    Lo que hiciste, y desde dónde
personas.json                     Las personas de tu canal, con el apodo que les diste
personas-olvidadas.json           Las que pidieron que no se guarde lo que escriben
canal/chat.json                   Los mensajes de tu chat
canal/comunidad.json              Seguidores, moderadores, VIP y suscriptores
canal/directos.json               Tus directos
canal/espectadores.json           Cuántos espectadores tenías en cada momento
canal/eventos.json                Seguimientos, suscripciones, bits y otros eventos
otros-canales/visitados.json      Los canales que abriste
otros-canales/favoritos.json      Los canales que marcaste como favoritos
otros-canales/mensajes.json       Lo que se escribió en sus directos mientras los veías
otros-canales/directos.json       Los directos que tuviste abiertos, donde moderas
otros-canales/espectadores.json   Cuántos espectadores tenían en cada momento

No incluye contraseñas, tokens ni claves. Tiene mensajes de otras personas: guárdalo con
cuidado y no lo publiques. En la actividad faltan los registros que dirían algo de otras
cuentas.
"""


class _Outlet:
    """Lo que el ZIP ya escribió y todavía no se envía."""

    def __init__(self) -> None:
        self._parts: list[bytes] = []

    def write(self, data: bytes, /) -> int:
        self._parts.append(data)
        return len(data)

    def flush(self) -> None:
        """La pide `zipfile`. Aquí no hay nada que vaciar."""

    def close(self) -> None:
        """También, y tampoco hay nada que cerrar."""

    def take(self) -> bytes:
        data = b"".join(self._parts)
        self._parts.clear()
        return data


async def _read_activity(
    audit: AuditLog, account: AppAccount
) -> AsyncGenerator[list[dict[str, Any]]]:
    """Lo que hizo la cuenta. Desde dónde solo se puede leer con su clave."""
    async for page in audit.read_account(account.number):
        yield [
            {
                "at": row.at,
                "action": row.action,
                "target": row.target,
                "outcome": row.outcome,
                "detail": json.loads(row.detail),
                "origin": audit.open_origin(row, account.audit_key),
            }
            for row in page
            # Solo se anota cuando otra cuenta lo tiene: aquí lo revelaría. Por eso
            # tampoco va el número de cada registro, que mostraría el que falta.
            if row.action != Action.FOREIGN_DATA
        ]


def _to_text(value: object) -> str:
    return value.isoformat() if isinstance(value, datetime | date) else str(value)


def _to_line(row: dict[str, Any]) -> str:
    if isinstance(data := row.get("event_data"), str):
        row["event_data"] = json.loads(data)
    return json.dumps(row, ensure_ascii=False, default=_to_text)


async def build_archive(
    repo: OwnDataRepository, audit: AuditLog, account: AppAccount
) -> AsyncGenerator[bytes]:
    """Un ZIP con una lista por archivo. Se envía mientras se arma: no queda copia."""
    outlet = _Outlet()
    with zipfile.ZipFile(outlet, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("LEEME.txt", _README)
        archive.writestr(
            "cuenta/datos.json",
            json.dumps(
                await repo.get_account(account.id),
                ensure_ascii=False,
                default=_to_text,
                indent=2,
            ),
        )
        yield outlet.take()
        lists = chain(
            repo.read_lists(account.id),
            [("actividad", _read_activity(audit, account))],
        )
        for name, pages in lists:
            with archive.open(f"{name}.json", "w", force_zip64=True) as file:
                separator = "[\n"
                async for rows in pages:
                    for row in rows:
                        file.write(f"{separator}{_to_line(row)}".encode())
                        separator = ",\n"
                    yield outlet.take()
                file.write(b"[]\n" if separator == "[\n" else b"\n]\n")
    yield outlet.take()
