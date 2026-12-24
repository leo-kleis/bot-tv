"""Qué se registra. Cada acción pertenece a un grupo, con el que se filtra."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from enum import StrEnum

type DetailValue = str | int | bool | None


class Category(StrEnum):
    ACCESS = "access"
    ACCOUNT = "account"
    TWITCH = "twitch"
    MODERATION = "moderation"
    CHANNEL = "channel"
    AGENT = "agent"
    SECURITY = "security"
    ADMIN = "admin"


class Outcome(StrEnum):
    """Cómo terminó. `STARTED` se escribe antes de actuar."""

    STARTED = "started"
    DONE = "done"
    REFUSED = "refused"
    FAILED = "failed"


class Action(StrEnum):
    """Acciones de la app. El grupo es lo que va antes del punto."""

    SIGN_IN = "access.sign_in"
    REQUEST_CODE = "access.request_code"
    SIGN_OUT = "access.sign_out"
    NEW_DEVICE = "access.new_device"
    CLOSE_SESSION = "access.close_session"
    RECOVER_PASSWORD = "access.recover_password"  # noqa: S105
    CONFIRM_IDENTITY = "access.confirm_identity"

    CREATE_ACCOUNT = "account.create"
    CHANGE_EMAIL = "account.change_email"
    VERIFY_EMAIL = "account.verify_email"
    CHANGE_PASSWORD = "account.change_password"  # noqa: S105
    ADD_PASSKEY = "account.add_passkey"
    REMOVE_PASSKEY = "account.remove_passkey"
    CHANGE_PROTECTION = "account.change_protection"
    CHANGE_PREFERENCE = "account.change_preference"
    CHANGE_SERVICE_KEY = "account.change_service_key"
    EXPORT_DATA = "account.export_data"
    DELETE_ACCOUNT = "account.delete"
    FORGET_PERSON = "account.forget_person"
    REMEMBER_PERSON = "account.remember_person"

    LINK_TWITCH = "twitch.link"
    UNLINK_TWITCH = "twitch.unlink"
    TWITCH_SESSION_ENDED = "twitch.session_ended"
    START_BOT = "twitch.start_bot"

    BAN = "moderation.ban"
    UNBAN = "moderation.unban"
    PURGE = "moderation.purge"
    DELETE_MESSAGE = "moderation.delete_message"
    CLEAR_CHAT = "moderation.clear_chat"

    UPDATE_STREAM = "channel.update_stream"
    CHANGE_ROLES = "channel.change_roles"
    CHANGE_NICKNAME = "channel.change_nickname"
    MARK_AS_BOT = "channel.mark_as_bot"
    CREATE_CLIP = "channel.create_clip"
    SEND_MESSAGE = "channel.send_message"
    VISIT_CHANNEL = "channel.visit"
    SYNC_FOLLOWERS = "channel.sync_followers"
    SYNC_ROLES = "channel.sync_roles"

    ASK_AGENT = "agent.ask"
    CHANGE_MODEL = "agent.change_model"
    CLEAR_CONVERSATION = "agent.clear_conversation"

    ACCESS_DENIED = "security.access_denied"
    FOREIGN_DATA = "security.foreign_data"
    LIMIT_EXCEEDED = "security.limit_exceeded"

    INSTALL = "admin.install"
    INVITE = "admin.invite"
    SUSPEND_ACCOUNT = "admin.suspend_account"
    RESTORE_ACCOUNT = "admin.restore_account"
    CLOSE_ACCOUNT_SESSIONS = "admin.close_account_sessions"
    CHANGE_SETTING = "admin.change_setting"
    VIEW_ACTIVITY = "admin.view_activity"
    EXPORT_ACTIVITY = "admin.export_activity"
    VERIFY_AUDIT = "admin.verify_audit"
    VIEW_LOGS = "admin.view_logs"
    DOWNLOAD_MASTER_KEY = "admin.download_master_key"
    SHUT_DOWN = "admin.shut_down"

    @property
    def category(self) -> Category:
        return Category(self.value.partition(".")[0])


@dataclass(frozen=True, slots=True)
class Actor:
    """Quién actúa y desde dónde.

    Sin número es alguien que todavía no entra, o el propio servidor. `origin_key` es la
    clave de su cuenta: al borrarla, ya no se puede leer desde dónde actuó.
    """

    account_number: int | None = None
    origin_key: bytes | None = field(default=None, repr=False)
    address: str | None = None
    device: str | None = None
    session_id: str | None = None

    def __post_init__(self) -> None:
        # Sin su clave, el origen se podría leer también después de borrar la cuenta.
        has_origin = self.address or self.device or self.session_id
        if self.account_number is not None and not self.origin_key and has_origin:
            raise ValueError("Falta la clave de la cuenta para guardar su origen.")


SERVER = Actor()


@dataclass(frozen=True, slots=True)
class AuditEvent:
    """Una fila por escribir. En `detail` no van claves ni el texto de un mensaje."""

    actor: Actor
    action: Action
    outcome: Outcome = Outcome.DONE
    target: str | None = None
    detail: Mapping[str, DetailValue] = field(default_factory=dict)
    started_id: int | None = None
