"""Instalación: de un servidor vacío a la cuenta de quien lo administra."""

from bot_tv.install.server import run_installer
from bot_tv.install.stage import OutdatedDatabaseError, Stage, find_stage

__all__ = ["OutdatedDatabaseError", "Stage", "find_stage", "run_installer"]
