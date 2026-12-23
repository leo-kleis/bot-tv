import logging

from rich.markup import escape

from bot_tv.utils.colors import CONSOLE, RESET, TIMESTAMP_COLOR
from bot_tv.utils.security import redact_secrets

# Colores para los niveles usando marcado Rich
LEVEL_COLORS: dict[int, str] = {
    logging.DEBUG: "[blue]",
    logging.INFO: "[green]",
    logging.WARNING: "[yellow]",
    logging.ERROR: "[red]",
    logging.CRITICAL: "[bold red]",
}

# Color por defecto para el nombre del módulo (cyan)
NAME_COLOR = "[cyan]"

# Colores específicos por módulo
MODULE_COLORS: dict[str, str] = {
    "components.followers_component": "[#C678DD]",
}


class RichConsoleHandler(logging.Handler):
    """Handler de logging que imprime usando la CONSOLE compartida de Rich."""

    def emit(self, record: logging.LogRecord) -> None:
        try:
            message = self.format(record)
            CONSOLE.print(message)
        except Exception:
            self.handleError(record)


class RichColorFormatter(logging.Formatter):
    """Formateador que genera marcado Rich para mantener el formato original."""

    def format(self, record: logging.LogRecord) -> str:
        level_color = LEVEL_COLORS.get(record.levelno, RESET)
        level = f"{level_color}{record.levelname:<8}{RESET}"
        name_color = MODULE_COLORS.get(record.name, NAME_COLOR)
        name = f"{name_color}{record.name}{RESET}"
        timestamp = self.formatTime(record, "%d/%m/%y %H:%M:%S")
        message = escape(record.getMessage())

        formatted = f"{TIMESTAMP_COLOR}[{timestamp}]{RESET} {level} {name}: {message}"

        if record.exc_info and not record.exc_text:
            record.exc_text = self.formatException(record.exc_info)
        if record.exc_text:
            if not formatted.endswith("\n"):
                formatted += "\n"
            formatted += escape(record.exc_text)
        if record.stack_info:
            if not formatted.endswith("\n"):
                formatted += "\n"
            formatted += escape(self.formatStack(record.stack_info))

        return redact_secrets(formatted)


def setup_logging(level: int = logging.INFO) -> None:
    """Configura el logging con colores personalizados usando Rich."""
    # Configurar el logger raíz en WARNING para silenciar logs del SDK/terceros
    root = logging.getLogger()
    root.setLevel(logging.WARNING)
    if not any(isinstance(h, RichConsoleHandler) for h in root.handlers):
        handler = RichConsoleHandler()
        handler.setFormatter(RichColorFormatter())
        root.addHandler(handler)

    # Configurar el logger específico de la aplicación en INFO
    app_logger = logging.getLogger("bot_tv")
    app_logger.setLevel(level)
    app_logger.propagate = True

    # Configurar los loggers de uvicorn para usar nuestro formateador
    for logger_name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        u_logger = logging.getLogger(logger_name)
        u_logger.setLevel(level)
        u_logger.propagate = True

    # Silenciar explícitamente otros loggers de Google SDK
    logging.getLogger("google").setLevel(logging.WARNING)
    logging.getLogger("google.antigravity").setLevel(logging.WARNING)
