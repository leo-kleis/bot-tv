"""Correos que envía la app: invitaciones, confirmaciones, recuperación y avisos."""

from bot_tv.mail.change import MailChange
from bot_tv.mail.message import Mail
from bot_tv.mail.sender import Mailer, MailError

__all__ = ["Mail", "MailChange", "MailError", "Mailer"]
