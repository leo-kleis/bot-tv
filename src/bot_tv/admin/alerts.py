"""Avisa a quien administra cuando algo no se ve bien."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
from collections.abc import Coroutine, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import TYPE_CHECKING

from bot_tv.audit import Action, Category, Outcome
from bot_tv.audit.labels import label_action

if TYPE_CHECKING:
    from bot_tv.accounts import AppAccount, Notices
    from bot_tv.audit import AuditLog, AuditReport
    from bot_tv.audit.seal import AuditRow
    from bot_tv.database.repositories.activity_repo import ActivityRepository
    from bot_tv.database.repositories.admin_repo import AdminRepository
    from bot_tv.database.repositories.alert_repo import Alert, AlertRepository

LOGGER = logging.getLogger(__name__)

_CHECK_SECONDS = 24 * 60 * 60.0
# Al abrir hay trabajo más urgente que recorrer toda la auditoría.
_FIRST_CHECK_SECONDS = 60.0


class AlertKind(StrEnum):
    SIGN_IN_ATTEMPTS = "sign_in_attempts"
    NEW_DEVICE = "new_device"
    FOREIGN_DATA = "foreign_data"
    MASS_MODERATION = "mass_moderation"
    DELICATE_CHANGE = "delicate_change"
    AUDIT_BROKEN = "audit_broken"
    MAIL_DOWN = "mail_down"


SIGN_IN_FAILURES, SIGN_IN_WINDOW = 10, timedelta(minutes=15)
MODERATION_ACTIONS, MODERATION_WINDOW = 20, timedelta(minutes=10)

# Cuánto pasa antes de repetir la misma alerta de la misma cuenta.
_QUIET: Mapping[AlertKind, timedelta] = {
    AlertKind.SIGN_IN_ATTEMPTS: SIGN_IN_WINDOW,
    AlertKind.NEW_DEVICE: timedelta(minutes=10),
    AlertKind.FOREIGN_DATA: timedelta(hours=1),
    AlertKind.MASS_MODERATION: timedelta(hours=1),
    AlertKind.DELICATE_CHANGE: timedelta(minutes=10),
    # No se arregla sola: repetirla cada día no dice nada nuevo.
    AlertKind.AUDIT_BROKEN: timedelta(days=30),
    AlertKind.MAIL_DOWN: timedelta(days=1),
}

_DELICATE = frozenset(
    {
        Action.CHANGE_EMAIL,
        Action.CHANGE_PASSWORD,
        Action.RECOVER_PASSWORD,
        Action.ADD_PASSKEY,
        Action.REMOVE_PASSKEY,
        Action.CHANGE_PROTECTION,
        Action.LINK_TWITCH,
        Action.UNLINK_TWITCH,
    }
)


@dataclass(frozen=True, slots=True)
class Checked:
    """La última vez que se comprobó la auditoría."""

    at: datetime
    report: AuditReport


class Alerts:
    """Mira lo que se va anotando en la auditoría, y la comprueba una vez al día."""

    def __init__(
        self,
        repo: AlertRepository,
        activity: ActivityRepository,
        admin: AdminRepository,
        audit: AuditLog,
        notices: Notices,
    ) -> None:
        self._repo = repo
        self._activity = activity
        self._admin = admin
        self._audit = audit
        self._notices = notices
        self._lock = asyncio.Lock()
        self._tasks: set[asyncio.Task[None]] = set()
        self._daily: asyncio.Task[None] | None = None
        self.last_check: Checked | None = None

    def start(self) -> None:
        self._audit.on_written(self._look_at)
        self._notices.on_down = self._mail_is_down
        self._daily = asyncio.create_task(self._check_daily())

    async def stop(self) -> None:
        if self._daily:
            self._daily.cancel()
        await asyncio.gather(
            *([self._daily] if self._daily else []),
            *self._tasks,
            return_exceptions=True,
        )
        self._daily = None

    def _look_at(self, rows: Sequence[AuditRow]) -> None:
        """Lo recién escrito. Aparte: quien hizo la acción no espera por esto."""
        # Muchas del mismo tipo en una escritura se miran una sola vez.
        found = {(_find_kind(row), row.account_number): row for row in rows}
        for (kind, _), row in found.items():
            if kind is not None:
                self._run(self._consider(row, kind))

    def _mail_is_down(self, error: str) -> None:
        self._run(self.add(AlertKind.MAIL_DOWN, None, {"error": error}))

    def _run(self, work: Coroutine[None, None, None]) -> None:
        task = asyncio.create_task(work)
        self._tasks.add(task)
        task.add_done_callback(self._finish)

    def _finish(self, task: asyncio.Task[None]) -> None:
        self._tasks.discard(task)
        if not task.cancelled() and (error := task.exception()):
            LOGGER.error("No se pudo revisar una alerta: %s", type(error).__name__)

    async def _consider(self, row: AuditRow, kind: AlertKind) -> None:
        number = row.account_number
        detail: dict[str, object] = {"row": row.id, "action": row.action}
        now = datetime.now(UTC)
        if kind is AlertKind.SIGN_IN_ATTEMPTS:
            failures = await self._activity.count_recent(
                now - SIGN_IN_WINDOW,
                actions=[Action.SIGN_IN],
                outcomes=[Outcome.REFUSED],
            )
            if failures < SIGN_IN_FAILURES:
                return
            # Son de todo el servidor: quien prueba cambia de cuenta.
            number, detail["count"] = None, failures
        elif kind is AlertKind.MASS_MODERATION:
            actions = await self._activity.count_recent(
                now - MODERATION_WINDOW,
                category=Category.MODERATION,
                outcomes=[Outcome.DONE],
                account_number=number,
            )
            if actions < MODERATION_ACTIONS:
                return
            detail["count"] = actions
        await self.add(kind, number, detail)

    async def add(
        self, kind: AlertKind, number: int | None, detail: Mapping[str, object]
    ) -> None:
        # De a una: dos a la vez no se verían, y saldría repetida.
        async with self._lock:
            alert = await self._repo.add(kind, number, detail, _QUIET[kind])
        if alert is not None:
            await self._tell(alert)

    async def _tell(self, alert: Alert) -> None:
        """Por correo, salvo lo suyo propio: de eso ya le llega el aviso normal."""
        summaries = await self._admin.list_accounts()
        accounts = {item.account.number: item.account for item in summaries}
        owner = next((a for a in accounts.values() if a.is_owner), None)
        if owner is None or alert.account_number == owner.number:
            return
        if alert.kind == AlertKind.MAIL_DOWN:
            return
        who = accounts.get(alert.account_number or 0)
        self._notices.alert(
            owner.email, *describe_alert(alert, who), who.number if who else None
        )

    async def check_audit(self) -> Checked:
        """Comprueba la cadena, y avisa si alguien la alteró."""
        report = await self._audit.verify()
        self.last_check = Checked(datetime.now(UTC), report)
        if not report.is_intact:
            LOGGER.critical(
                "La auditoría no está íntegra: %s, registro %s.",
                report.problem,
                report.row_id,
            )
            detail = {"problem": report.problem, "row": report.row_id}
            await self.add(AlertKind.AUDIT_BROKEN, None, detail)
        return self.last_check

    async def _check_daily(self) -> None:
        await asyncio.sleep(_FIRST_CHECK_SECONDS)
        while True:
            with contextlib.suppress(Exception):
                await self.check_audit()
                await self._repo.delete_older_than(self._audit.retention)
            await asyncio.sleep(_CHECK_SECONDS)


def _find_kind(row: AuditRow) -> AlertKind | None:
    if row.action == Action.FOREIGN_DATA:
        return AlertKind.FOREIGN_DATA
    if row.action == Action.SIGN_IN:
        if row.outcome == Outcome.REFUSED:
            return AlertKind.SIGN_IN_ATTEMPTS
        is_new = json.loads(row.detail).get("new_device") is True
        return AlertKind.NEW_DEVICE if row.outcome == Outcome.DONE and is_new else None
    if row.outcome != Outcome.DONE:
        return None
    if row.category == Category.MODERATION:
        return AlertKind.MASS_MODERATION
    return AlertKind.DELICATE_CHANGE if row.action in _DELICATE else None


def describe_alert(alert: Alert, account: AppAccount | None) -> tuple[str, str]:
    """Título y texto. Sin dirección ni equipo: eso se ve al entrar."""
    who = account.name if account else "Alguien"
    count = alert.detail.get("count")
    match AlertKind(alert.kind):
        case AlertKind.SIGN_IN_ATTEMPTS:
            return (
                "Muchos intentos de entrada",
                f"{count} fallos en 15 minutos.",
            )
        case AlertKind.NEW_DEVICE:
            return "Dispositivo nuevo", f"{who} entró desde un equipo que no conocemos."
        case AlertKind.FOREIGN_DATA:
            return (
                "Intento de ver datos de otra cuenta",
                f"{who} pidió algo que no es suyo. No se le entregó.",
            )
        case AlertKind.MASS_MODERATION:
            return (
                "Moderación masiva",
                f"{who} hizo {count} acciones de moderación en 10 minutos.",
            )
        case AlertKind.DELICATE_CHANGE:
            what = label_action(str(alert.detail.get("action"))).lower()
            return "Cambio delicado", f"{who}: {what}."
        case AlertKind.AUDIT_BROKEN:
            return (
                "La auditoría no está íntegra",
                "Alguien cambió o borró registros, o se restauró un respaldo antiguo.",
            )
        case AlertKind.MAIL_DOWN:
            return "Los correos no salen", str(alert.detail.get("error") or "")
