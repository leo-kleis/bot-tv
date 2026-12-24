"""Llaves de acceso (WebAuthn): entrar con la huella, el rostro o el PIN del equipo."""

from __future__ import annotations

import json
import secrets
import time
from collections.abc import Mapping
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any
from urllib.parse import urlsplit
from uuid import UUID

from webauthn import (
    base64url_to_bytes,
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    AuthenticatorTransport,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from bot_tv.accounts.errors import AccessError, AccessProblem
from bot_tv.accounts.models import AppAccount, Session, SignInMethod, Visitor
from bot_tv.accounts.sessions import require_confirmed
from bot_tv.accounts.throttle import Counter, Throttle
from bot_tv.audit import Action, AuditEvent, Outcome
from bot_tv.config import SealError, Vault

if TYPE_CHECKING:
    from bot_tv.accounts.access import Access
    from bot_tv.accounts.notices import Notices
    from bot_tv.accounts.profile import Profile
    from bot_tv.accounts.sessions import OpenedKeys, SessionStore
    from bot_tv.audit import AuditLog
    from bot_tv.database.repositories.passkey_repo import Passkey, PasskeyRepository

_APP_NAME = "bot-tv"
_LOCAL_HOST = "localhost"
MAX_PASSKEYS = 10
_MAX_NAME = 60
_ATTEMPT_SECONDS = 5 * 60.0
_ATTEMPT_PURPOSE = "passkey-attempt"
_CHALLENGE_BYTES = 32


@dataclass(frozen=True, slots=True)
class Site:
    """Dónde vale una llave: el nombre del sitio y su dirección completa."""

    rp_id: str
    origin: str


def find_site(request_origin: str, public_url: str | None) -> Site:
    """El sitio de una petición: `localhost` o la dirección pública, y ninguno más.

    Una llave no admite direcciones numéricas. Y aceptar cualquier nombre dejaría que
    una copia de la app en otro sitio pidiera llaves a este servidor.
    """
    asked = urlsplit(request_origin)
    if asked.hostname == _LOCAL_HOST:
        return Site(_LOCAL_HOST, request_origin)
    if public_url:
        public = urlsplit(public_url)
        origin = f"{public.scheme}://{public.netloc}"
        if public.hostname and request_origin == origin:
            return Site(public.hostname, origin)
    raise AccessError(AccessProblem.PASSKEY_SITE)


@dataclass(frozen=True, slots=True)
class Challenge:
    """Lo que el navegador le pide al equipo, y el intento que hay que devolver."""

    options: dict[str, Any]
    attempt: str


class Passkeys:
    """Crea, usa y quita llaves."""

    def __init__(
        self,
        repo: PasskeyRepository,
        access: Access,
        profile: Profile,
        sessions: SessionStore,
        *,
        throttle: Throttle,
        audit: AuditLog,
        notices: Notices,
        vault: Vault,
    ) -> None:
        self._repo = repo
        self._access = access
        self._profile = profile
        self._sessions = sessions
        self._throttle = throttle
        self._audit = audit
        self._notices = notices
        self._vault = vault
        # Intentos ya usados, hasta que vencen: una respuesta copiada no sirve otra vez.
        self._spent: dict[bytes, float] = {}

    # ── El intento ─────────────────────────────────────────────────────────

    def _start(self, use: str, site: Site) -> tuple[bytes, str]:
        """Un desafío nuevo. Va cifrado al navegador: pedir muchos no ocupa memoria."""
        challenge = secrets.token_bytes(_CHALLENGE_BYTES)
        content = [challenge.hex(), time.time() + _ATTEMPT_SECONDS]
        context = (use, site.origin)
        return challenge, self._vault.seal(
            _ATTEMPT_PURPOSE, context, json.dumps(content)
        )

    def _spend(self, use: str, site: Site, attempt: str) -> bytes:
        """Desafío de un intento. Solo una vez, y para el mismo uso y sitio."""
        now = time.time()
        self._spent = {c: until for c, until in self._spent.items() if until > now}
        try:
            opened = self._vault.unseal(_ATTEMPT_PURPOSE, (use, site.origin), attempt)
        except SealError:
            raise AccessError(AccessProblem.PASSKEY_FAILED) from None
        text, expires_at = json.loads(opened)
        challenge = bytes.fromhex(text)
        if now > expires_at or challenge in self._spent:
            raise AccessError(AccessProblem.PASSKEY_FAILED)
        self._spent[challenge] = expires_at
        return challenge

    # ── Agregar y quitar ───────────────────────────────────────────────────

    async def list_for(self, account: AppAccount) -> list[Passkey]:
        return await self._repo.list_for(account.id)

    async def start_adding(self, session: Session, site: Site) -> Challenge:
        require_confirmed(session)
        account = session.account
        known = await self._repo.list_for(account.id)
        if len(known) >= MAX_PASSKEYS:
            raise AccessError(AccessProblem.TOO_MANY_PASSKEYS)
        challenge, attempt = self._start(_adding(account), site)
        options = generate_registration_options(
            rp_id=site.rp_id,
            rp_name=_APP_NAME,
            user_id=account.id.bytes,
            user_name=account.email,
            user_display_name=account.name,
            challenge=challenge,
            timeout=int(_ATTEMPT_SECONDS * 1000),
            authenticator_selection=AuthenticatorSelectionCriteria(
                # Guardada en el equipo: se puede entrar sin escribir el correo.
                resident_key=ResidentKeyRequirement.REQUIRED,
                user_verification=UserVerificationRequirement.REQUIRED,
            ),
            exclude_credentials=[
                _describe(key) for key in known if key.rp_id == site.rp_id
            ],
        )
        return Challenge(json.loads(options_to_json(options)), attempt)

    async def finish_adding(
        self,
        session: Session,
        site: Site,
        attempt: str,
        credential: Mapping[str, Any],
        visitor: Visitor,
        name: str = "",
    ) -> None:
        require_confirmed(session)
        account = session.account
        challenge = self._spend(_adding(account), site, attempt)
        try:
            verified = verify_registration_response(
                credential=dict(credential),
                expected_challenge=challenge,
                expected_rp_id=site.rp_id,
                expected_origin=site.origin,
                require_user_verification=True,
            )
        except WebAuthnException, ValueError:
            raise AccessError(AccessProblem.PASSKEY_FAILED) from None
        name = name.strip()[:_MAX_NAME] or visitor.device
        actor = visitor.as_actor(account, session.id)
        async with self._audit.action(
            actor, Action.ADD_PASSKEY, target=name, detail={"site": site.rp_id}
        ) as step:
            is_added = await self._repo.add(
                account.id,
                credential_id=verified.credential_id,
                public_key=verified.credential_public_key,
                sign_count=verified.sign_count,
                transports=_known_transports(credential),
                rp_id=site.rp_id,
                name=name,
                limit=MAX_PASSKEYS,
            )
            if not is_added:
                step.refuse(AccessProblem.PASSKEY_FAILED)
                raise AccessError(AccessProblem.PASSKEY_FAILED)
        self._notices.passkey_added(account.email, name)

    async def remove(
        self, session: Session, passkey_id: UUID, visitor: Visitor
    ) -> None:
        require_confirmed(session)
        account = session.account
        await self._profile.require_another_way(account)
        actor = visitor.as_actor(account, session.id)
        async with self._audit.action(actor, Action.REMOVE_PASSKEY) as step:
            name = await self._repo.remove(account.id, passkey_id)
            if name is None:
                step.refuse(AccessProblem.PASSKEY_FAILED)
                raise AccessError(AccessProblem.PASSKEY_FAILED)
            step.detail["name"] = name
        self._notices.passkey_removed(account.email, name)

    # ── Usar ───────────────────────────────────────────────────────────────

    def start_using(self, site: Site) -> Challenge:
        """No dice qué llaves hay: el equipo muestra las suyas."""
        challenge, attempt = self._start("use", site)
        options = generate_authentication_options(
            rp_id=site.rp_id,
            challenge=challenge,
            timeout=int(_ATTEMPT_SECONDS * 1000),
            user_verification=UserVerificationRequirement.REQUIRED,
        )
        return Challenge(json.loads(options_to_json(options)), attempt)

    async def sign_in(
        self, site: Site, attempt: str, credential: Mapping[str, Any], visitor: Visitor
    ) -> OpenedKeys:
        """Entra con una llave."""
        account = await self._prove(site, attempt, credential, visitor)
        return await self._access.enter(account, visitor, SignInMethod.PASSKEY)

    async def confirm(
        self,
        session: Session,
        site: Site,
        attempt: str,
        credential: Mapping[str, Any],
        visitor: Visitor,
    ) -> None:
        """Demuestra de nuevo quién es, para un cambio delicado."""
        account = await self._prove(site, attempt, credential, visitor)
        actor = visitor.as_actor(session.account, session.id)
        async with self._audit.action(
            actor, Action.CONFIRM_IDENTITY, detail={"method": SignInMethod.PASSKEY}
        ) as step:
            if account.id != session.account.id:
                step.refuse("other_account")
                raise AccessError(AccessProblem.PASSKEY_FAILED)
            await self._sessions.confirm(session)

    async def _prove(
        self, site: Site, attempt: str, credential: Mapping[str, Any], visitor: Visitor
    ) -> AppAccount:
        """De quién es la llave que respondió."""
        challenge = self._spend("use", site, attempt)
        # Una llave no se adivina: se cuenta para que probar no cueste consultas.
        counted = (Counter.PASSKEY, visitor.address)
        if until := await self._throttle.reserve(counted):
            if self._throttle.is_new_wait(until):
                self._audit.enqueue(
                    AuditEvent(
                        visitor.as_actor(),
                        Action.LIMIT_EXCEEDED,
                        Outcome.REFUSED,
                        detail={"action": Action.SIGN_IN},
                    )
                )
            raise AccessError(AccessProblem.TOO_MANY, until)
        account = await self._check(site, challenge, credential)
        if account is None:
            self._audit.enqueue(
                AuditEvent(
                    visitor.as_actor(),
                    Action.SIGN_IN,
                    Outcome.REFUSED,
                    detail={
                        "method": SignInMethod.PASSKEY,
                        "reason": AccessProblem.PASSKEY_FAILED,
                    },
                )
            )
            raise AccessError(AccessProblem.PASSKEY_FAILED)
        await self._throttle.succeed(counted)
        return account

    async def _check(
        self, site: Site, challenge: bytes, credential: Mapping[str, Any]
    ) -> AppAccount | None:
        try:
            credential_id = base64url_to_bytes(str(credential.get("rawId", "")))
            stored = await self._repo.find(credential_id, site.rp_id)
            if stored is None or not _is_for(credential, stored.account):
                return None
            verified = verify_authentication_response(
                credential=dict(credential),
                expected_challenge=challenge,
                expected_rp_id=site.rp_id,
                expected_origin=site.origin,
                credential_public_key=stored.public_key,
                credential_current_sign_count=stored.sign_count,
                require_user_verification=True,
            )
        except WebAuthnException, ValueError:
            return None
        is_first = await self._repo.mark_used(
            stored.id, stored.sign_count, verified.new_sign_count
        )
        return stored.account if is_first else None


def _adding(account: AppAccount) -> str:
    # Atado a la cuenta: el desafío de una no sirve para agregarle una llave a otra.
    return f"add:{account.id}"


def _is_for(credential: Mapping[str, Any], account: AppAccount) -> bool:
    """La cuenta que el equipo anotó al crear la llave tiene que ser la misma."""
    response = credential.get("response")
    handle = response.get("userHandle") if isinstance(response, Mapping) else None
    return isinstance(handle, str) and base64url_to_bytes(handle) == account.id.bytes


def _describe(key: Passkey) -> PublicKeyCredentialDescriptor:
    transports = [AuthenticatorTransport(name) for name in key.transports]
    return PublicKeyCredentialDescriptor(id=key.credential_id, transports=transports)


def _known_transports(credential: Mapping[str, Any]) -> list[str]:
    """Cómo se conecta el equipo (interno, USB, teléfono), sin lo que no se conozca."""
    response = credential.get("response")
    names = response.get("transports") if isinstance(response, Mapping) else None
    known = {transport.value for transport in AuthenticatorTransport}
    return [n for n in names if n in known] if isinstance(names, list) else []
