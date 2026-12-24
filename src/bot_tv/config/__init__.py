"""Configuración del servidor.

La interna (dirección de la base y clave maestra) no vive en la base y nunca llega al
navegador ni a los registros. Los ajustes sí: se cambian desde la app.
"""

from bot_tv.config.folder import protected_folder
from bot_tv.config.server_config import (
    ServerConfig,
    ServerConfigError,
    format_master_key,
    has_environment_key,
    load_server_config,
    new_master_key,
    parse_master_key,
    read_server_file,
    save_server_config,
)
from bot_tv.config.server_settings import (
    GoogleApp,
    MailAccount,
    ServerSettings,
    SettingName,
    TwitchApp,
)
from bot_tv.config.vault import SealError, Vault, get_vault, init_vault

__all__ = [
    "GoogleApp",
    "MailAccount",
    "SealError",
    "ServerConfig",
    "ServerConfigError",
    "ServerSettings",
    "SettingName",
    "TwitchApp",
    "Vault",
    "format_master_key",
    "get_vault",
    "has_environment_key",
    "init_vault",
    "load_server_config",
    "new_master_key",
    "parse_master_key",
    "protected_folder",
    "read_server_file",
    "save_server_config",
]
