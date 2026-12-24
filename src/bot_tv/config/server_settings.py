"""Ajustes de todo el servidor, que quien lo administra cambia desde la app."""

from __future__ import annotations

import logging
import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import timedelta
from enum import StrEnum
from typing import TYPE_CHECKING

from bot_tv.config.vault import SealError, Vault

if TYPE_CHECKING:
    from bot_tv.database.repositories.server_settings_repo import (
        ServerSettingsRepository,
    )

LOGGER = logging.getLogger(__name__)

_SEAL_PURPOSE = "server-setting"
_DEFAULT_AUDIT_DAYS = 365
_DEFAULT_LOG_DAYS = 30


class SettingName(StrEnum):
    TWITCH_CLIENT_ID = "twitch_client_id"
    TWITCH_CLIENT_SECRET = "twitch_client_secret"  # noqa: S105
    MAIL_ADDRESS = "mail_address"
    MAIL_PASSWORD = "mail_password"  # noqa: S105
    PUBLIC_URL = "public_url"
    AUDIT_RETENTION_DAYS = "audit_retention_days"
    LOG_RETENTION_DAYS = "log_retention_days"
    INSTALL_STEP = "install_step"


_SECRETS = frozenset({SettingName.TWITCH_CLIENT_SECRET, SettingName.MAIL_PASSWORD})

# Lo que antes se escribía en `.env`.
_FORMER_VARIABLES = {
    "TWITCH_CLIENT_ID": SettingName.TWITCH_CLIENT_ID,
    "TWITCH_CLIENT_SECRET": SettingName.TWITCH_CLIENT_SECRET,
}


@dataclass(frozen=True, slots=True)
class TwitchApp:
    """Aplicación registrada en la consola de Twitch."""

    client_id: str
    client_secret: str = field(repr=False)


@dataclass(frozen=True, slots=True)
class MailAccount:
    """Cuenta de Gmail desde la que salen los correos."""

    address: str
    password: str = field(repr=False)


class ServerSettings:
    """Ajustes en memoria. Un cambio vale de inmediato, sin reiniciar."""

    def __init__(self, repo: ServerSettingsRepository, vault: Vault) -> None:
        self._repo = repo
        self._vault = vault
        self._values: dict[SettingName, str] = {}

    async def load(self) -> None:
        """Lee los ajustes guardados."""
        self._values = {}
        for name, value in (await self._repo.get_all()).items():
            if name not in set(SettingName):
                continue
            setting = SettingName(name)
            try:
                self._values[setting] = self._open(setting, value)
            except SealError:
                LOGGER.error(
                    "El ajuste %s no se puede abrir con la clave maestra de este "
                    "servidor: hay que definirlo de nuevo.",
                    setting,
                )

    async def import_from_environment(self) -> None:
        """Toma de `.env` lo que ya estaba definido ahí, una sola vez."""
        found = {
            setting: value
            for variable, setting in _FORMER_VARIABLES.items()
            if (value := os.getenv(variable, "").strip())
            and setting not in self._values
        }
        if found:
            await self.save(found)
            LOGGER.info("La aplicación de Twitch pasó de .env a la base de datos.")

    async def save(self, values: Mapping[SettingName, str]) -> None:
        """Guarda varios ajustes juntos."""
        sealed: dict[str, tuple[str, bool]] = {
            name: (self._seal(name, value), name in _SECRETS)
            for name, value in values.items()
        }
        await self._repo.save(sealed)
        self._values.update(values)

    async def remove(self, *names: SettingName) -> None:
        await self._repo.delete(names)
        for name in names:
            self._values.pop(name, None)

    def _seal(self, name: SettingName, value: str) -> str:
        if name not in _SECRETS:
            return value
        return self._vault.seal(_SEAL_PURPOSE, (name,), value)

    def _open(self, name: SettingName, value: str) -> str:
        if name not in _SECRETS:
            return value
        return self._vault.unseal(_SEAL_PURPOSE, (name,), value)

    @property
    def twitch_app(self) -> TwitchApp | None:
        client_id = self._values.get(SettingName.TWITCH_CLIENT_ID)
        client_secret = self._values.get(SettingName.TWITCH_CLIENT_SECRET)
        if not client_id or not client_secret:
            return None
        return TwitchApp(client_id, client_secret)

    @property
    def mail_account(self) -> MailAccount | None:
        address = self._values.get(SettingName.MAIL_ADDRESS)
        password = self._values.get(SettingName.MAIL_PASSWORD)
        return MailAccount(address, password) if address and password else None

    @property
    def public_url(self) -> str | None:
        """Dirección con que se abre la app desde afuera, sin barra al final."""
        url = self._values.get(SettingName.PUBLIC_URL)
        return url.rstrip("/") if url else None

    @property
    def install_step(self) -> str | None:
        """Paso en que quedó la instalación. Sin ninguno, ya terminó."""
        return self._values.get(SettingName.INSTALL_STEP)

    @property
    def audit_retention(self) -> timedelta:
        return self._days(SettingName.AUDIT_RETENTION_DAYS, _DEFAULT_AUDIT_DAYS)

    @property
    def log_retention(self) -> timedelta:
        return self._days(SettingName.LOG_RETENTION_DAYS, _DEFAULT_LOG_DAYS)

    def _days(self, name: SettingName, default: int) -> timedelta:
        return timedelta(days=int(self._values.get(name, default)))
