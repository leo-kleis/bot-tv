"""Instalación: de un servidor vacío a la cuenta de quien lo administra."""

from bot_tv.install.code import asks_code
from bot_tv.install.server import run_installer
from bot_tv.install.stage import OutdatedDatabaseError, Stage, find_stage

__all__ = [
    "OutdatedDatabaseError",
    "Stage",
    "asks_code",
    "find_stage",
    "run_installer",
]
