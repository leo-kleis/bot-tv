"""Un correo de la app: un título, unos párrafos y a lo más un botón."""

from __future__ import annotations

from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from html import escape

APP_NAME = "bot-tv"
_FOOTER = "Te escribe bot-tv. Si no esperabas este correo, no hagas nada."

# Los programas de correo no leen hojas de estilo: cada etiqueta lleva el suyo.
_BODY = "margin:0;padding:32px 16px;background:#f4f3f8;font-family:Arial,sans-serif"
_CARD = "max-width:480px;margin:0 auto;padding:32px;background:#fff;border-radius:14px"
_TITLE = "margin:0 0 16px;font-size:20px;line-height:1.3;color:#1a1626"
_TEXT = "margin:0 0 16px;font-size:15px;line-height:1.55;color:#3d3750"
_BUTTON = (
    "display:inline-block;padding:13px 22px;border-radius:10px;background:#6d35c9;"
    "color:#fff;font-size:15px;font-weight:bold;text-decoration:none"
)
_SMALL = "margin:20px 0 0;font-size:13px;line-height:1.5;color:#6b6580"


@dataclass(frozen=True, slots=True)
class Mail:
    """Contenido de un correo. El asunto es también su título."""

    subject: str
    paragraphs: tuple[str, ...]
    button: tuple[str, str] | None = None

    def build(self, sender: str, to: str) -> EmailMessage:
        """El correo en sus dos formas: texto simple y con diseño."""
        message = EmailMessage()
        message["Subject"] = self.subject
        message["From"] = formataddr((APP_NAME, sender))
        message["To"] = to
        message["Message-ID"] = make_msgid(domain=sender.rpartition("@")[2])
        # Que una respuesta automática (vacaciones) no conteste a la app.
        message["Auto-Submitted"] = "auto-generated"
        message.set_content(self._as_text())
        message.add_alternative(self._as_html(), subtype="html")
        return message

    def _as_text(self) -> str:
        parts = [self.subject, *self.paragraphs]
        if self.button:
            label, url = self.button
            parts.append(f"{label}:\n{url}")
        return "\n\n".join([*parts, _FOOTER]) + "\n"

    def _as_html(self) -> str:
        parts = [f'<h1 style="{_TITLE}">{escape(self.subject)}</h1>']
        parts += [f'<p style="{_TEXT}">{escape(text)}</p>' for text in self.paragraphs]
        if self.button:
            label, url = self.button
            link = escape(url, quote=True)
            parts += [
                f'<p><a href="{link}" style="{_BUTTON}">{escape(label)}</a></p>',
                f'<p style="{_SMALL}">Si el botón no abre, copia esta dirección:<br>'
                f"{escape(url)}</p>",
            ]
        parts.append(f'<p style="{_SMALL}">{escape(_FOOTER)}</p>')
        return (
            f'<!doctype html><html lang="es"><body style="{_BODY}">'
            f'<div style="{_CARD}">{"".join(parts)}</div></body></html>'
        )
