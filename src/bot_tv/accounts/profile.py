"""Lo que cada persona cambia de su propia cuenta."""

from __future__ import annotations

from datetime import timedelta
from typing import TYPE_CHECKING
from uuid import UUID

from bot_tv.accounts.access import mask_identifier
from bot_tv.accounts.errors import AccessError, AccessProblem
from bot_tv.accounts.keys import KeyKind, KeyMaker
from bot_tv.accounts.models import AppAccount, Session, Visitor
from bot_tv.accounts.sessions import require_confirmed
from bot_tv.accounts.throttle import Counter, Throttle
from bot_tv.audit import Action, AuditEvent, Outcome

if TYPE_CHECKING:
    from bot_tv.accounts.notices import Notices
    from bot_tv.accounts.passwords import Passwords
    from bot_tv.accounts.sessions import SessionStore
    from bot_tv.audit import AuditLog
    from bot_tv.database.repositories.account_repo import AccountRepository

CHANGE_EMAIL_LIFETIME = timedelta(hours=24)


class Profile:
    """Correo, contraseña, refuerzos y dispositivos. Todo queda anotado y se avisa."""

    def __init__(
        self,
        accounts: AccountRepository,
        sessions: SessionStore,
        *,
        keys: KeyMaker,
        passwords: Passwords,
        throttle: Throttle,
        audit: AuditLog,
        notices: Notices,
    ) -> None:
        self._accounts = accounts
        self._sessions = sessions
        self._keys = keys
        self._passwords = passwords
        self._throttle = throttle
        self._audit = audit
        self._notices = notices

    # ── Correo ─────────────────────────────────────────────────────────────

    async def request_email_change(
        self, session: Session, email: str, visitor: Visitor
    ) -> None:
        """Envía un enlace al correo nuevo. Hasta abrirlo, sigue el de siempre.

        Si ya es de otra cuenta, termina igual: solo lo sabe quien lea ese correo.
        """
        require_confirmed(session)
        account, email = session.account, email.strip().lower()
        # Aparte de los de recuperar: pedir cambios no debe agotar esos, que son la
        # forma de detenerlos.
        counted = (Counter.RECOVERY, f"change-email {account.email}")
        if until := await self._throttle.reserve(counted):
            if self._throttle.is_new_wait(until):
                self._audit.enqueue(
                    AuditEvent(
                        visitor.as_actor(account, session.id),
                        Action.LIMIT_EXCEEDED,
                        Outcome.REFUSED,
                        detail={"action": Action.CHANGE_EMAIL},
                    )
                )
            raise AccessError(AccessProblem.TOO_MANY, until)
        actor = visitor.as_actor(account, session.id)
        async with self._audit.action(
            actor,
            Action.CHANGE_EMAIL,
            target=mask_identifier(email),
            detail={"step": "requested"},
        ):
            # Al de siempre: si lo pidió otra persona, todavía se puede detener.
            self._notices.email_change_requested(account.email, mask_identifier(email))
            if await self._accounts.has_email(email):
                self._notices.already_registered(email)
                return
            key, fingerprint = self._keys.new(KeyKind.CHANGE_EMAIL)
            await self._accounts.create_link(
                KeyKind.CHANGE_EMAIL,
                fingerprint,
                CHANGE_EMAIL_LIFETIME,
                account_id=account.id,
                email=email,
            )
        self._notices.change_email(email, key)

    async def finish_email_change(self, key: str, visitor: Visitor) -> None:
        """Desde el enlace: quien lo abre demostró que el correo nuevo es suyo."""
        fingerprint = self._keys.read(KeyKind.CHANGE_EMAIL, key)
        link = (
            await self._accounts.get_link(KeyKind.CHANGE_EMAIL, fingerprint)
            if fingerprint
            else None
        )
        account = (
            await self._accounts.get(link.account_id)
            if link and link.account_id
            else None
        )
        if fingerprint is None or link is None or account is None:
            raise AccessError(AccessProblem.BAD_LINK)
        async with self._audit.action(
            visitor.as_actor(account),
            Action.CHANGE_EMAIL,
            target=mask_identifier(link.email or ""),
            detail={"step": "changed", "previous": mask_identifier(account.email)},
        ) as step:
            changed = await self._accounts.change_email(fingerprint)
            if changed is None:
                step.refuse(AccessProblem.BAD_LINK)
                raise AccessError(AccessProblem.BAD_LINK)
            await self._sessions.recheck(account.id)
        current, previous = changed
        self._notices.email_changed(previous, current.email)

    # ── Contraseña ─────────────────────────────────────────────────────────

    async def change_password(
        self, session: Session, password: str, visitor: Visitor
    ) -> None:
        """Cambia la contraseña y deja abierto solo este navegador."""
        require_confirmed(session)
        account = session.account
        await self._passwords.check(password, account.email)
        password_hash = await self._passwords.hash(password)
        actor = visitor.as_actor(account, session.id)
        async with self._audit.action(actor, Action.CHANGE_PASSWORD):
            await self._accounts.set_password(account.id, password_hash)
            await self._sessions.forget_other_devices(account.id, session)
            await self._sessions.recheck(account.id)
        self._notices.password_changed(account.email)

    # ── Refuerzos ──────────────────────────────────────────────────────────

    async def set_only_strong(
        self, session: Session, visitor: Visitor, *, is_on: bool
    ) -> None:
        """Que la contraseña deje de servir para entrar."""
        require_confirmed(session)
        if is_on and not await self._accounts.count_strong_ways(session.account.id):
            raise AccessError(AccessProblem.NO_STRONG_WAY)
        await self._set_protection(session, visitor, "only_strong_sign_in", is_on=is_on)

    async def set_code_on_new_device(
        self, session: Session, visitor: Visitor, *, is_on: bool
    ) -> None:
        """Pedir un código del correo al entrar con contraseña desde un equipo nuevo."""
        require_confirmed(session)
        # Sin correos, el código nunca llegaría.
        if is_on and not self._notices.can_send:
            raise AccessError(AccessProblem.NO_MAIL)
        await self._set_protection(session, visitor, "code_on_new_device", is_on=is_on)

    async def _set_protection(
        self, session: Session, visitor: Visitor, name: str, *, is_on: bool
    ) -> None:
        account = session.account
        actor = visitor.as_actor(account, session.id)
        async with self._audit.action(
            actor, Action.CHANGE_PROTECTION, target=name, detail={"on": is_on}
        ):
            await self._accounts.set_protection(account.id, name, is_on=is_on)
            await self._sessions.recheck(account.id)
        self._notices.protection_changed(account.email, name, is_on=is_on)

    async def require_another_way(self, account: AppAccount) -> None:
        """Antes de quitar una llave o Twitch: que no sea lo último con que entra."""
        if not account.only_strong_sign_in:
            return
        if await self._accounts.count_strong_ways(account.id) <= 1:
            raise AccessError(AccessProblem.LAST_STRONG_WAY)

    # ── Dispositivos ───────────────────────────────────────────────────────

    async def close_device(
        self, session: Session, device_id: UUID, visitor: Visitor
    ) -> None:
        """Cierra lo que tenga abierto un navegador, que pasa a ser desconocido."""
        actor = visitor.as_actor(session.account, session.id)
        async with self._audit.action(
            actor, Action.CLOSE_SESSION, detail={"which": "one"}
        ):
            await self._sessions.forget_device(session.account.id, device_id)

    async def close_other_devices(self, session: Session, visitor: Visitor) -> None:
        actor = visitor.as_actor(session.account, session.id)
        async with self._audit.action(
            actor, Action.CLOSE_SESSION, detail={"which": "others"}
        ):
            await self._sessions.forget_other_devices(session.account.id, session)
