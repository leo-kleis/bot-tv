"""Correos de las cuentas. Salen aparte, sin hacer esperar a quien los provocó."""

from __future__ import annotations

import asyncio
import logging
import time
from collections import defaultdict, deque
from collections.abc import Callable, Coroutine
from typing import TYPE_CHECKING, Any

from bot_tv.mail import Mail, MailError

if TYPE_CHECKING:
    from bot_tv.accounts.models import Visitor
    from bot_tv.config import ServerSettings
    from bot_tv.mail import Mailer

LOGGER = logging.getLogger(__name__)

VERIFY_PATH = "/confirmar"
RESET_PATH = "/recuperar"
INVITE_PATH = "/registro"
CLOSE_DEVICE_PATH = "/cerrar"
ADMIN_ACCOUNTS_PATH = "/administracion/cuentas"
ADMIN_ALERTS_PATH = "/administracion/alertas"
SIGN_IN_PATH = "/entrar"

# Avisos a una misma persona en un día. Los enlaces y códigos que pide no cuentan.
_MAX_TOLD = 20
_TOLD_WINDOW_SECONDS = 24 * 60 * 60.0

_PROTECTION_NAMES = {
    "only_strong_sign_in": "Entrar solo con Twitch o llave de acceso",
    "code_on_new_device": "Código al correo en un equipo nuevo",
}


class Notices:
    """Prepara y envía cada correo."""

    def __init__(self, mailer: Mailer, settings: ServerSettings) -> None:
        self._mailer = mailer
        self._settings = settings
        self._tasks: set[asyncio.Task[None]] = set()
        # Cuándo se le avisó algo a cada persona.
        self._told: defaultdict[str, deque[float]] = defaultdict(deque)
        # Los correos dejaron de salir y no se arregla solo.
        self.on_down: Callable[[str], None] | None = None

    @property
    def can_send(self) -> bool:
        """Sin la dirección pública no se puede armar ningún enlace."""
        return self._mailer.is_configured and self._settings.public_url is not None

    def link(self, path: str, key: str) -> str:
        """Enlace a una pantalla de la app.

        La clave va después del `#`: el navegador no la envía al servidor, y así no
        queda en registros ni en el sitio al que se salga desde ahí. La dirección sale
        de los ajustes y no de la petición, que cualquiera puede escribir a su gusto.
        """
        return f"{self._settings.public_url}{path}{f'#{key}' if key else ''}"

    def verify_email(self, to: str, key: str) -> None:
        self._send(to, self._verification(key))

    def _verification(self, key: str) -> Mail:
        return Mail(
            "Confirma tu correo",
            (
                "Así sabremos que esta dirección es tuya. "
                "El enlace sirve una vez y vence en 24 horas.",
            ),
            ("Confirmar", self.link(VERIFY_PATH, key)),
        )

    async def try_sender(self, to: str, key: str) -> None:
        """Envía ahora mismo, para saber si sale. Falla con `MailError`."""
        await self._mailer.send(to, self._verification(key))

    def sender_changed(self) -> Mail:
        """La prueba de otra cuenta que envía: llega recién cuando ya funciona."""
        return Mail(
            "Los correos de bot-tv salen desde aquí",
            (
                "Cambiaste la cuenta que los envía, y esta es la prueba.",
                "Si no fuiste tú, recupera la cuenta desde la entrada, con “¿Olvidaste "
                "tu contraseña?”, y revisa Correos en Administración, Servidor.",
            ),
            ("Abrir bot-tv", self.link(SIGN_IN_PATH, "")),
        )

    def change_email(self, to: str, key: str) -> None:
        self._send(
            to,
            Mail(
                "Confirma tu correo nuevo",
                (
                    "Pediste usar esta dirección en bot-tv. "
                    "El enlace sirve una vez y vence en 24 horas.",
                ),
                ("Confirmar", self.link(VERIFY_PATH, key)),
            ),
        )

    def email_change_requested(self, to: str, hidden: str) -> None:
        """Al correo de siempre, antes de que cambie: todavía se puede detener."""
        self._send(
            to,
            Mail(
                "Pidieron cambiar tu correo en bot-tv",
                (
                    f"El nuevo sería {hidden}. Hasta que abran el enlace que enviamos "
                    "ahí, sigue siendo este.",
                    "Si no fuiste tú, recupera la cuenta ahora con “¿Olvidaste "
                    "tu contraseña?”: ese enlace deja de servir y se cierran todas las "
                    "sesiones.",
                ),
                ("Recuperar la cuenta", self.link(RESET_PATH, "")),
            ),
        )

    def email_changed(self, previous: str, current: str) -> None:
        """Al correo anterior, que ya no sirve para recuperar la cuenta."""
        self._send(
            previous,
            Mail(
                "Tu correo en bot-tv cambió",
                (
                    f"Ahora es {current}.",
                    "Si no fuiste tú, avisa de inmediato a quien administra el "
                    "servidor: con el correo nuevo pueden recuperar tu cuenta.",
                ),
            ),
        )

    def already_registered(self, to: str) -> None:
        """A quien intenta registrarse con un correo que ya tiene cuenta."""
        self._send(
            to,
            Mail(
                "Ya tienes una cuenta",
                (
                    "Alguien intentó crear una cuenta con este correo, y ya hay una.",
                    "Si fuiste tú, entra con ella. Si olvidaste la contraseña, "
                    "puedes recuperarla desde ahí.",
                ),
                ("Entrar", self.link(SIGN_IN_PATH, "")),
            ),
        )

    def reset_password(self, to: str, key: str) -> None:
        self._send(
            to,
            Mail(
                "Recupera tu contraseña",
                (
                    "Pediste crear una contraseña nueva. "
                    "El enlace sirve una vez y vence en 30 minutos.",
                    "Si no fuiste tú, no hagas nada: tu contraseña sigue igual.",
                ),
                ("Crear contraseña", self.link(RESET_PATH, key)),
            ),
        )

    def recovered(self, to: str) -> None:
        self._changed(
            to,
            "Recuperaste tu cuenta",
            "Se cerraron todas las sesiones. Al entrar, vuelve a vincular Twitch y a "
            "agregar tus llaves de acceso.",
        )

    def password_changed(self, to: str) -> None:
        self._changed(to, "Tu contraseña cambió", "Se cerraron tus otras sesiones.")

    def sign_in_code(self, to: str, code: str, visitor: Visitor) -> None:
        self._send(
            to,
            Mail(
                f"{code} es tu código para entrar",
                (
                    f"Alguien escribió tu contraseña desde {visitor.device} "
                    f"({visitor.address}). El código vence en 10 minutos.",
                    "Si no fuiste tú, cambia tu contraseña: alguien la sabe.",
                ),
            ),
        )

    def new_device(self, to: str, visitor: Visitor, key: str) -> None:
        self._tell(
            to,
            Mail(
                "Entraron a tu cuenta desde un equipo nuevo",
                (
                    f"{visitor.device}, dirección {visitor.address}.",
                    "Si no fuiste tú, cierra esa sesión y cambia tu contraseña.",
                ),
                ("No fui yo", self.link(CLOSE_DEVICE_PATH, key)),
            ),
        )

    def protection_changed(self, to: str, name: str, *, is_on: bool) -> None:
        self._changed(
            to,
            f"{'Encendiste' if is_on else 'Apagaste'} un refuerzo de tu cuenta",
            f"{_PROTECTION_NAMES[name]}.",
        )

    def passkey_added(self, to: str, name: str) -> None:
        self._changed(to, "Agregaste una llave de acceso", f"Nombre: {name}.")

    def passkey_removed(self, to: str, name: str) -> None:
        self._changed(to, "Quitaste una llave de acceso", f"Nombre: {name}.")

    def twitch_linked(self, to: str, username: str, role: str) -> None:
        self._changed(
            to, "Vinculaste una cuenta de Twitch", f"{username}, como {role}."
        )

    def twitch_unlinked(self, to: str, role: str) -> None:
        self._changed(to, "Desvinculaste una cuenta de Twitch", f"Era la de {role}.")

    def invite(self, to: str, key: str, owner: str) -> None:
        self._send(
            to,
            Mail(
                "Te invitaron a bot-tv",
                (
                    f"{owner} te invitó a usar bot-tv con tu canal de Twitch: chat, "
                    "moderación, estadísticas y un agente que responde sobre él.",
                    "El enlace es solo para este correo, sirve una vez y vence en 48 "
                    "horas. Antes de crear la cuenta puedes leer qué se registra.",
                ),
                ("Crear mi cuenta", self.link(INVITE_PATH, key)),
            ),
        )

    def alert(self, to: str, title: str, text: str, number: int | None) -> None:
        """A quien administra. Desde ahí se cierran sesiones o se suspende."""
        if number is None:
            button = ("Ver las alertas", self.link(ADMIN_ALERTS_PATH, ""))
        else:
            path = f"{ADMIN_ACCOUNTS_PATH}?cuenta={number}"
            button = ("Ver la cuenta", self.link(path, ""))
        self._send(to, Mail(f"Alerta: {title.lower()}", (text,), button))

    def data_exported(self, to: str) -> None:
        self._changed(
            to,
            "Descargaste tus datos",
            "El archivo tiene tu historial y tu actividad, sin claves. Guárdalo con "
            "cuidado.",
        )

    def account_deleted(self, to: str) -> None:
        """El último: después la app ya no sabe a quién escribirle."""
        self._send(
            to,
            Mail(
                "Tu cuenta de bot-tv se borró",
                (
                    "Se borraron tu historial, tus apodos, tus claves y tus conexiones "
                    "con Twitch. No se puede deshacer.",
                    "En la auditoría queda lo que hiciste, con un número en vez de tu "
                    "cuenta, hasta que venza.",
                    "Si no fuiste tú, avisa a quien administra el servidor.",
                ),
            ),
        )

    def _changed(self, to: str, subject: str, what: str) -> None:
        self._tell(
            to,
            Mail(
                subject,
                (
                    what,
                    "Si no fuiste tú, recupera la cuenta desde la entrada, con "
                    "“¿Olvidaste tu contraseña?”.",
                ),
                ("Abrir bot-tv", self.link(SIGN_IN_PATH, "")),
            ),
        )

    def _tell(self, to: str, mail: Mail) -> None:
        """Avisa de algo que ya pasó.

        Lo que la persona puede repetir sin fin no puede gastar los correos del día, que
        son de todos. Con tantos avisos ya se enteró, y queda en la auditoría.
        """
        now, told = time.monotonic(), self._told[to]
        while told and now - told[0] > _TOLD_WINDOW_SECONDS:
            told.popleft()
        if len(told) >= _MAX_TOLD:
            LOGGER.warning("Demasiados avisos a una misma persona: este no sale.")
            return
        told.append(now)
        self._send(to, mail)

    def _send(self, to: str, mail: Mail) -> None:
        self.run_later(self._deliver(to, mail))

    async def _deliver(self, to: str, mail: Mail) -> None:
        try:
            await self._mailer.send(to, mail)
        except MailError as e:
            LOGGER.error("Correo sin enviar: %s", e)
            if e.needs_owner and self.on_down:
                self.on_down(str(e))

    def run_later(self, work: Coroutine[Any, Any, None]) -> None:
        """Hace algo aparte. Su duración no le dice nada a quien espera la respuesta."""
        task = asyncio.create_task(work)
        self._tasks.add(task)
        task.add_done_callback(self._finish)

    def _finish(self, task: asyncio.Task[None]) -> None:
        self._tasks.discard(task)
        if not task.cancelled() and (error := task.exception()):
            LOGGER.error("Falló algo que se hacía aparte: %s", type(error).__name__)

    async def close(self) -> None:
        """Espera a que salga lo pendiente."""
        while self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)
