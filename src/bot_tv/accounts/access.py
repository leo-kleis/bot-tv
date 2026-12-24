"""Entrar, registrarse con una invitación y recuperar la contraseña.

Quien prueba desde afuera no debe poder saber si una cuenta existe: ni por lo que se le
responde, ni por cuánto demora.
"""

from __future__ import annotations

import hmac
import json
import time
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, NoReturn
from uuid import UUID, uuid4

from bot_tv.accounts.errors import AccessError, AccessProblem
from bot_tv.accounts.keys import KeyKind, KeyMaker
from bot_tv.accounts.models import AppAccount, Session, SignInMethod, Visitor
from bot_tv.accounts.throttle import Counted, Counter, Throttle
from bot_tv.audit import Action, AuditEvent, Outcome
from bot_tv.config import SealError, Vault

if TYPE_CHECKING:
    from bot_tv.accounts.notices import Notices
    from bot_tv.accounts.passwords import Passwords
    from bot_tv.accounts.sessions import OpenedKeys, SessionStore
    from bot_tv.audit import AuditLog
    from bot_tv.config import MailAccount
    from bot_tv.database.repositories.account_repo import (
        AccountRepository,
        Link,
        SignInCandidate,
    )

INVITE_LIFETIME = timedelta(hours=48)
VERIFY_LIFETIME = timedelta(hours=24)
RESET_LIFETIME = timedelta(minutes=30)
CODE_LIFETIME = timedelta(minutes=10)
_CLOSE_DEVICE_SECONDS = 7 * 24 * 60 * 60.0
_CLOSE_DEVICE_PURPOSE = "close-device"
# Al crear la cuenta, avisar de un equipo nuevo no dice nada.
_FIRST_TIME = frozenset({SignInMethod.LINK, SignInMethod.INSTALL})


@dataclass(frozen=True, slots=True)
class CodeRequested:
    """Falta el código que se envió al correo."""

    key: str


class Access:
    """Todo lo que puede hacer alguien que todavía no entra."""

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
        vault: Vault,
    ) -> None:
        self._accounts = accounts
        self._sessions = sessions
        self._keys = keys
        self._passwords = passwords
        self._throttle = throttle
        self._audit = audit
        self._notices = notices
        self._vault = vault

    # ── Entrar ─────────────────────────────────────────────────────────────

    async def sign_in_with_password(
        self, identifier: str, password: str, visitor: Visitor
    ) -> OpenedKeys | CodeRequested:
        """Entra con correo o usuario de Twitch, y la contraseña de la app."""
        identifier = _clean_identifier(identifier)
        if not identifier.isprintable():
            # La base no puede buscarlo: fallaría antes de contar el intento.
            raise AccessError(AccessProblem.WRONG_DATA)
        if visitor.browser is None:
            # Un navegador desconocido que ya debe esperar no gasta ni una consulta.
            counted = _counted_for(identifier, None, visitor)
            if until := self._throttle.waits_until(*counted):
                self._stop(Action.SIGN_IN, identifier, None, visitor, until)
        found = await self._accounts.find_for_sign_in(identifier, visitor.browser)
        account = found.account if found else None
        counted = _counted_for(identifier, found, visitor)
        if until := await self._throttle.reserve(*counted):
            self._stop(Action.SIGN_IN, identifier, account, visitor, until)

        stored = found.password_hash if found else None
        is_right = await self._passwords.verify(password, stored)
        if found is None or account is None or not is_right:
            self._refuse(identifier, account, visitor, AccessProblem.WRONG_DATA)
            raise AccessError(AccessProblem.WRONG_DATA)

        # Desde aquí sabe la contraseña: ya se le puede decir qué pasa con la cuenta.
        if problem := _why_not_with_password(account):
            self._refuse(identifier, account, visitor, problem)
            if problem is AccessProblem.EMAIL_UNVERIFIED:
                self._notices.run_later(self._send_verification(account))
            raise AccessError(problem)
        if account.code_on_new_device and found.device_id is None:
            # Los intentos no se olvidan todavía: si no, saber la contraseña permitiría
            # pedir códigos y probarlos sin límite.
            return await self._request_code(account, visitor)
        await self._throttle.succeed(*counted)
        return await self.enter(account, visitor, SignInMethod.PASSWORD)

    async def _request_code(
        self, account: AppAccount, visitor: Visitor
    ) -> CodeRequested:
        key, fingerprint = self._keys.new(KeyKind.SIGN_IN_CODE)
        await self._accounts.create_link(
            KeyKind.SIGN_IN_CODE,
            fingerprint,
            CODE_LIFETIME,
            account_id=account.id,
            email=account.email,
        )
        code = self._keys.code_for(fingerprint)
        self._notices.sign_in_code(account.email, code, visitor)
        self._audit.enqueue(AuditEvent(visitor.as_actor(account), Action.REQUEST_CODE))
        return CodeRequested(key)

    async def sign_in_with_code(
        self, key: str, code: str, visitor: Visitor
    ) -> OpenedKeys:
        """Termina de entrar desde un equipo nuevo, con el código del correo."""
        fingerprint = self._keys.read(KeyKind.SIGN_IN_CODE, key)
        if fingerprint is None:
            raise AccessError(AccessProblem.BAD_LINK)
        account = await self._accounts.count_code_attempt(fingerprint)
        if account is None:
            raise AccessError(AccessProblem.BAD_LINK)
        expected = self._keys.code_for(fingerprint)
        if not hmac.compare_digest(code.strip().encode(), expected.encode()):
            self._refuse(None, account, visitor, AccessProblem.WRONG_CODE)
            raise AccessError(AccessProblem.WRONG_CODE)
        if not await self._accounts.spend_code(fingerprint):
            raise AccessError(AccessProblem.BAD_LINK)
        await self._throttle.succeed(*_counted_for(account.email, None, visitor))
        return await self.enter(account, visitor, SignInMethod.PASSWORD)

    async def sign_in_with_twitch(
        self, twitch_id: str, username: str, visitor: Visitor
    ) -> OpenedKeys:
        """Entra quien ya se identificó en Twitch con una cuenta vinculada."""
        account = await self._accounts.find_by_twitch(twitch_id)
        if account is None:
            detail = {
                "method": SignInMethod.TWITCH,
                "reason": AccessProblem.TWITCH_NOT_LINKED,
            }
            self._audit.enqueue(
                AuditEvent(
                    visitor.as_actor(),
                    Action.SIGN_IN,
                    Outcome.REFUSED,
                    username,
                    detail,
                )
            )
            raise AccessError(AccessProblem.TWITCH_NOT_LINKED)
        return await self.enter(account, visitor, SignInMethod.TWITCH)

    # ── Demostrar de nuevo quién es ────────────────────────────────────────

    async def confirm_with_password(
        self, session: Session, password: str, visitor: Visitor
    ) -> None:
        account = session.account
        counted = (Counter.DEVICE, str(session.device_id))
        if until := await self._throttle.reserve(counted):
            self._stop(Action.CONFIRM_IDENTITY, account.email, account, visitor, until)
        stored = await self._accounts.get_password_hash(account.id)
        is_right = await self._passwords.verify(password, stored)
        await self._confirm(session, visitor, SignInMethod.PASSWORD, is_right=is_right)
        await self._throttle.succeed(counted)

    async def confirm_with_twitch(
        self, session: Session, twitch_id: str, visitor: Visitor
    ) -> None:
        found = await self._accounts.find_by_twitch(twitch_id)
        is_own = found is not None and found.id == session.account.id
        await self._confirm(session, visitor, SignInMethod.TWITCH, is_right=is_own)

    async def _confirm(
        self,
        session: Session,
        visitor: Visitor,
        method: SignInMethod,
        *,
        is_right: bool,
    ) -> None:
        actor = visitor.as_actor(session.account, session.id)
        async with self._audit.action(
            actor, Action.CONFIRM_IDENTITY, detail={"method": method}
        ) as step:
            if not is_right:
                step.refuse(AccessProblem.WRONG_DATA)
                raise AccessError(AccessProblem.WRONG_DATA)
            await self._sessions.confirm(session)

    async def enter(
        self, account: AppAccount, visitor: Visitor, method: SignInMethod
    ) -> OpenedKeys:
        """Abre la sesión de quien ya demostró quién es, por cualquier forma."""
        session_id = uuid4()
        actor = visitor.as_actor(account, session_id)
        async with self._audit.action(
            actor, Action.SIGN_IN, detail={"method": method}
        ) as step:
            opened = await self._sessions.open(session_id, account, visitor, method)
            if opened is None:
                # Si estaba activa, su contraseña cambió mientras se entraba.
                problem = (
                    AccessProblem.WRONG_DATA
                    if account.is_active
                    else AccessProblem.SUSPENDED
                )
                step.refuse(problem)
                raise AccessError(problem)
            step.detail["new_device"] = opened.is_new_device
        device_id = opened.session.device_id
        if opened.is_new_device and device_id and method not in _FIRST_TIME:
            key = self._seal_device(account.id, device_id)
            self._notices.new_device(account.email, visitor, key)
        return opened

    async def sign_out(self, session: Session, visitor: Visitor) -> None:
        actor = visitor.as_actor(session.account, session.id)
        async with self._audit.action(actor, Action.SIGN_OUT):
            await self._sessions.close(session)

    # ── "No fui yo", desde el aviso de un equipo nuevo ─────────────────────

    def _seal_device(self, account_id: UUID, device_id: UUID) -> str:
        content = [str(account_id), str(device_id), time.time() + _CLOSE_DEVICE_SECONDS]
        return self._vault.seal(_CLOSE_DEVICE_PURPOSE, (), json.dumps(content))

    async def close_unknown_device(self, key: str, visitor: Visitor) -> None:
        """Saca al equipo del aviso. Repetirlo no hace nada más."""
        try:
            content = json.loads(self._vault.unseal(_CLOSE_DEVICE_PURPOSE, (), key))
            account_id, device_id, expires_at = content
        except SealError:
            raise AccessError(AccessProblem.BAD_LINK) from None
        account = await self._accounts.get(UUID(account_id))
        if account is None or time.time() > expires_at:
            raise AccessError(AccessProblem.BAD_LINK)
        actor = visitor.as_actor(account)
        async with self._audit.action(
            actor, Action.CLOSE_SESSION, detail={"from": "notice"}
        ):
            await self._sessions.forget_device(account.id, UUID(device_id))

    # ── Registrarse ────────────────────────────────────────────────────────

    async def get_invitation(self, key: str) -> Link:
        """Una invitación que todavía sirve, para mostrar el formulario."""
        fingerprint = self._keys.read(KeyKind.INVITE, key)
        link = (
            await self._accounts.get_link(KeyKind.INVITE, fingerprint)
            if fingerprint
            else None
        )
        if link is None:
            raise AccessError(AccessProblem.BAD_LINK)
        return link

    async def register(
        self,
        key: str,
        email: str,
        password: str,
        *,
        privacy_version: str,
        visitor: Visitor,
    ) -> None:
        """Crea la cuenta y envía el enlace que confirma el correo.

        Si el correo ya tiene cuenta, termina igual: solo lo sabe quien lea ese correo.
        """
        invitation = await self.get_invitation(key)
        email = email.strip().lower()
        if invitation.email and invitation.email != email:
            raise AccessError(AccessProblem.BAD_LINK)
        if until := await self._throttle.reserve((Counter.ADDRESS, visitor.address)):
            self._stop(Action.CREATE_ACCOUNT, email, None, visitor, until)
        await self._passwords.check(password, email)
        password_hash = await self._passwords.hash(password)
        actor = visitor.as_actor()
        async with self._audit.action(
            actor, Action.CREATE_ACCOUNT, target=mask_identifier(email)
        ) as step:
            account = await self._accounts.create_account(
                email,
                email.partition("@")[0],
                password_hash,
                privacy_version,
                invite=self._keys.read(KeyKind.INVITE, key),
            )
            if account is None:
                step.refuse("already_registered")
            else:
                step.detail["account"] = account.number
        if account:
            self._notices.run_later(self._send_verification(account))
        else:
            self._notices.already_registered(email)

    async def _send_verification(self, account: AppAccount) -> None:
        if await self._throttle.reserve((Counter.RECOVERY, account.email)):
            return
        key = await self._new_verification(account)
        self._notices.verify_email(account.email, key)

    async def send_first_mail(self, account: AppAccount, sender: MailAccount) -> None:
        """Prueba la cuenta que envía correos, confirmando el de quien administra."""
        key = await self._new_verification(account)
        await self._notices.try_sender(sender, account.email, key)

    async def _new_verification(self, account: AppAccount) -> str:
        key, fingerprint = self._keys.new(KeyKind.VERIFY_EMAIL)
        await self._accounts.create_link(
            KeyKind.VERIFY_EMAIL,
            fingerprint,
            VERIFY_LIFETIME,
            account_id=account.id,
            email=account.email,
        )
        return key

    async def verify_email(self, key: str, visitor: Visitor) -> OpenedKeys:
        """Confirma el correo y entra: quien abre el enlace demostró que es suyo."""
        fingerprint = self._keys.read(KeyKind.VERIFY_EMAIL, key)
        account = await self._get_link_account(KeyKind.VERIFY_EMAIL, fingerprint)
        if fingerprint is None or account is None:
            raise AccessError(AccessProblem.BAD_LINK)
        actor = visitor.as_actor(account)
        async with self._audit.action(actor, Action.VERIFY_EMAIL) as step:
            verified = await self._accounts.verify_email(fingerprint)
            if verified is None:
                step.refuse(AccessProblem.BAD_LINK)
                raise AccessError(AccessProblem.BAD_LINK)
        return await self.enter(verified, visitor, SignInMethod.LINK)

    async def _get_link_account(
        self, kind: KeyKind, fingerprint: bytes | None
    ) -> AppAccount | None:
        """De quién es un enlace que todavía sirve, sin gastarlo."""
        link = await self._accounts.get_link(kind, fingerprint) if fingerprint else None
        if link is None or link.account_id is None:
            return None
        return await self._accounts.get(link.account_id)

    # ── Recuperar la contraseña ────────────────────────────────────────────

    async def request_recovery(self, identifier: str, visitor: Visitor) -> None:
        """Envía el enlace si la cuenta existe. La respuesta es siempre la misma."""
        identifier = _clean_identifier(identifier)
        if until := await self._throttle.reserve((Counter.ADDRESS, visitor.address)):
            self._stop(Action.RECOVER_PASSWORD, identifier, None, visitor, until)
        if identifier.isprintable():
            self._notices.run_later(self._recover(identifier, visitor))

    async def _recover(self, identifier: str, visitor: Visitor) -> None:
        found = await self._accounts.find_for_sign_in(identifier, visitor.browser)
        account = found.account if found else None
        is_sent = False
        if account and account.is_active:
            is_sent = not await self._throttle.reserve(
                (Counter.RECOVERY, account.email)
            )
        self._audit.enqueue(
            AuditEvent(
                visitor.as_actor(account),
                Action.RECOVER_PASSWORD,
                Outcome.DONE if is_sent else Outcome.REFUSED,
                None if account else mask_identifier(identifier),
                {"step": "requested"},
            )
        )
        if account is None or not is_sent:
            return
        key, fingerprint = self._keys.new(KeyKind.RESET_PASSWORD)
        await self._accounts.create_link(
            KeyKind.RESET_PASSWORD,
            fingerprint,
            RESET_LIFETIME,
            account_id=account.id,
            email=account.email,
        )
        self._notices.reset_password(account.email, key)

    async def reset_password(
        self, key: str, password: str, visitor: Visitor
    ) -> AppAccount:
        """Cambia la contraseña, que pasa a ser la única forma de entrar."""
        fingerprint = self._keys.read(KeyKind.RESET_PASSWORD, key)
        account = await self._get_link_account(KeyKind.RESET_PASSWORD, fingerprint)
        if fingerprint is None or account is None:
            raise AccessError(AccessProblem.BAD_LINK)
        # Antes de gastar el enlace: si no sirve, se puede escribir otra.
        await self._passwords.check(password, account.email)
        password_hash = await self._passwords.hash(password)
        actor = visitor.as_actor(account)
        async with self._audit.action(
            actor, Action.RECOVER_PASSWORD, detail={"step": "changed"}
        ) as step:
            changed = await self._accounts.reset_password(fingerprint, password_hash)
            # También si no: pudo cambiarla un intento cuya respuesta se perdió.
            await self._sessions.close_all(account.id)
            if changed is None:
                step.refuse(AccessProblem.BAD_LINK)
                raise AccessError(AccessProblem.BAD_LINK)
        await self._throttle.forget(
            (Counter.ACCOUNT, account.email), (Counter.RECOVERY, account.email)
        )
        self._notices.recovered(account.email)
        return account

    # ── Común ──────────────────────────────────────────────────────────────

    def _stop(
        self,
        action: Action,
        identifier: str,
        account: AppAccount | None,
        visitor: Visitor,
        until: datetime,
    ) -> NoReturn:
        """Hay que esperar: queda anotado, y se dice hasta cuándo."""
        if self._throttle.is_new_wait(until):
            self._audit.enqueue(
                AuditEvent(
                    visitor.as_actor(account),
                    Action.LIMIT_EXCEEDED,
                    Outcome.REFUSED,
                    None if account else mask_identifier(identifier),
                    {"action": action},
                )
            )
        raise AccessError(AccessProblem.TOO_MANY, until)

    def _refuse(
        self,
        identifier: str | None,
        account: AppAccount | None,
        visitor: Visitor,
        problem: AccessProblem,
    ) -> None:
        # En cola: escribirlo ahora demoraría distinto que un intento correcto, y un
        # ataque gastaría una consulta por intento.
        self._audit.enqueue(
            AuditEvent(
                visitor.as_actor(account),
                Action.SIGN_IN,
                Outcome.REFUSED,
                None if account or not identifier else mask_identifier(identifier),
                {"method": SignInMethod.PASSWORD, "reason": problem},
            )
        )


def _clean_identifier(identifier: str) -> str:
    """Lo escrito, en minúsculas como se guarda.

    Aquí y no en la base: no pasan a minúsculas igual todas las letras, y dos formas de
    escribir la misma cuenta tendrían cada una sus propios intentos.
    """
    return identifier.strip().lower()


def _counted_for(
    identifier: str, found: SignInCandidate | None, visitor: Visitor
) -> list[Counted]:
    """Qué se cuenta en un intento con contraseña."""
    if found and found.device_id:
        return [(Counter.DEVICE, str(found.device_id))]
    # Lo escrito y no la cuenta: si el correo y el usuario compartieran la espera, se
    # sabría que son de la misma persona.
    return [(Counter.ACCOUNT, identifier), (Counter.ADDRESS, visitor.address)]


def _why_not_with_password(account: AppAccount) -> AccessProblem | None:
    if not account.is_active:
        return AccessProblem.SUSPENDED
    # Quien administra entra igual: su correo se confirma después de instalar.
    if not account.is_email_verified and not account.is_owner:
        return AccessProblem.EMAIL_UNVERIFIED
    if account.only_strong_sign_in:
        return AccessProblem.ONLY_STRONG
    return None


def mask_identifier(identifier: str) -> str:
    """Lo justo para reconocerlo. Alguien pudo escribir ahí su contraseña."""
    _, _, domain = identifier.partition("@")
    is_email = "." in domain and not any(char.isspace() for char in identifier)
    return f"{identifier[:1]}•••{f'@{domain}' if is_email else ''}"
