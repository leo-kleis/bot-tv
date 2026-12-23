"""Auditoría: qué hizo cada cuenta, desde dónde y cómo terminó.

La base rechaza cambiar o borrar filas, y cada una lleva un sello calculado con la
anterior: una alteración se nota aunque la haga quien administra la base.
"""

from bot_tv.audit.events import Action, Actor, AuditEvent, Category, Outcome
from bot_tv.audit.log import AuditLog, AuditStep, AuditUnavailableError
from bot_tv.audit.verify import AuditProblem, AuditReport

__all__ = [
    "Action",
    "Actor",
    "AuditEvent",
    "AuditLog",
    "AuditProblem",
    "AuditReport",
    "AuditStep",
    "AuditUnavailableError",
    "Category",
    "Outcome",
]
