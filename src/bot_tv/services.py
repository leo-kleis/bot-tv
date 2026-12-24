"""Lo que comparte todo el servidor: ajustes, auditoría, cuentas y correos."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

import asyncpg

from bot_tv.accounts import (
    Access,
    KeyMaker,
    Notices,
    OwnerRescue,
    Passkeys,
    Passwords,
    Profile,
    SessionStore,
    Throttle,
)
from bot_tv.admin import Activity, Alerts
from bot_tv.audit import AuditLog
from bot_tv.audit.mirror import AuditMirror
from bot_tv.config import ServerSettings, Vault, protected_folder
from bot_tv.database.repositories import (
    AccountRepository,
    AccountSecretRepository,
    ActivityRepository,
    AdminRepository,
    AlertRepository,
    OwnDataRepository,
    PasskeyRepository,
    ProfileRepository,
    ServerSettingsRepository,
    SessionRepository,
    ThrottleRepository,
    TokenRepository,
)
from bot_tv.database.repositories.audit_repo import AuditRepository
from bot_tv.database.repositories.visited_repo import VisitedRepository
from bot_tv.database.usage import USAGE
from bot_tv.logs import LogStore
from bot_tv.mail import MailChange, Mailer
from bot_tv.visited import VisitedCleanup


@dataclass(frozen=True, slots=True)
class Services:
    """Una de cada una por servidor."""

    vault: Vault
    settings: ServerSettings
    audit: AuditLog
    keys: KeyMaker
    accounts: AccountRepository
    tokens: TokenRepository
    twitch_profiles: ProfileRepository
    secrets: AccountSecretRepository
    own_data: OwnDataRepository
    mailer: Mailer
    mail_change: MailChange
    passwords: Passwords
    sessions: SessionStore
    notices: Notices
    access: Access
    profile: Profile
    passkeys: Passkeys
    rescue: OwnerRescue
    admin: AdminRepository
    activity: Activity
    alerts: Alerts
    alert_repo: AlertRepository
    logs: LogStore
    visited_cleanup: VisitedCleanup
    # Tiene un máximo de operaciones al mes, que Administración muestra.
    is_prisma: bool

    async def start(self) -> None:
        """Empieza a escribir lo que se acumula y a borrar lo que vence."""
        self.logs.start()
        await USAGE.start(self.settings)
        self.audit.retention = self.settings.audit_retention
        self.audit.start()
        self.sessions.start()
        self.rescue.start()
        self.alerts.start()
        self.visited_cleanup.start()

    async def close(self) -> None:
        """Termina los correos y la auditoría que estaban pendientes."""
        await self.rescue.stop()
        await self.visited_cleanup.stop()
        await self.sessions.stop()
        await self.audit.close()
        await self.alerts.stop()
        await self.notices.close()
        await USAGE.stop(self.settings)
        self.logs.stop()


async def create_services(
    pool: asyncpg.Pool, vault: Vault, audit_folder: Path, *, is_prisma: bool = False
) -> Services:
    settings = ServerSettings(ServerSettingsRepository(pool), vault)
    await settings.load()
    audit = AuditLog(AuditRepository(pool), vault, AuditMirror(audit_folder))
    keys = KeyMaker(vault)
    accounts, tokens = AccountRepository(pool), TokenRepository(pool)
    sessions = SessionStore(SessionRepository(pool), keys)
    throttle = Throttle(ThrottleRepository(pool), vault)
    mailer = Mailer(settings)
    notices = Notices(mailer, settings)
    passwords = Passwords(vault)
    access = Access(
        accounts,
        sessions,
        keys=keys,
        passwords=passwords,
        throttle=throttle,
        audit=audit,
        notices=notices,
        vault=vault,
    )
    profile = Profile(
        accounts,
        sessions,
        keys=keys,
        passwords=passwords,
        throttle=throttle,
        audit=audit,
        notices=notices,
    )
    passkeys = Passkeys(
        PasskeyRepository(pool),
        access,
        profile,
        sessions,
        throttle=throttle,
        audit=audit,
        notices=notices,
        vault=vault,
    )
    rescue = OwnerRescue(
        protected_folder(), accounts, keys=keys, audit=audit, notices=notices
    )
    admin, activity_repo = AdminRepository(pool), ActivityRepository(pool)
    alert_repo = AlertRepository(pool)
    return Services(
        vault=vault,
        settings=settings,
        audit=audit,
        keys=keys,
        accounts=accounts,
        tokens=tokens,
        twitch_profiles=ProfileRepository(pool),
        secrets=AccountSecretRepository(pool),
        own_data=OwnDataRepository(pool),
        mailer=mailer,
        mail_change=MailChange(settings, mailer),
        passwords=passwords,
        sessions=sessions,
        notices=notices,
        access=access,
        profile=profile,
        passkeys=passkeys,
        rescue=rescue,
        admin=admin,
        activity=Activity(activity_repo, audit),
        alerts=Alerts(alert_repo, activity_repo, admin, audit, notices),
        alert_repo=alert_repo,
        # Junto a la copia de la auditoría: cada base tiene los suyos.
        logs=LogStore(audit_folder / "logs", lambda: settings.log_retention),
        visited_cleanup=VisitedCleanup(VisitedRepository(pool)),
        is_prisma=is_prisma,
    )


def is_prisma_database(database_url: str) -> bool:
    return (urlsplit(database_url).hostname or "").endswith(".prisma.io")


def audit_folder_for(database_url: str) -> Path:
    """Carpeta de la copia de la auditoría de una base.

    Cada base tiene la suya: con la de otra, la comprobación diría que faltan filas.
    """
    url = urlsplit(database_url)
    place = f"{url.hostname}:{url.port}{url.path}"
    name = hashlib.sha256(place.encode()).hexdigest()[:16]
    return protected_folder() / "audit" / name
