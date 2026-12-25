# Reglas Arquitectónicas y de Mantenibilidad Obligatorias

1. **Arquitectura 100% Web App & PWA**:
   - El proyecto opera exclusivamente a través del servidor web (`Starlette` + `Uvicorn`) y su Dashboard interactivo PWA (`src/bot_tv/main.py`).
   - Queda prohibido reintroducir modos de consola CLI/REPL (`prompt-toolkit`), consumidores de terminal o hooks de teclado de sistema operativo (`keyboard`). Toda acción o atajo (como `F6` para clips) debe gestionarse desde la interfaz web y sus endpoints REST/WebSocket.

2. **Base de Datos Híbrida (Prisma Postgres + `asyncpg`)**:
   - Consultar siempre `docs/database.md` y `prisma/schema.prisma` al interactuar o modificar entidades de la base de datos.
   - El esquema y las migraciones viven exclusivamente en Prisma (`prisma/schema.prisma` y `prisma/migrations/`), conectándose a la base de datos de **Prisma Console (Prisma Postgres)**.
   - En tiempo de ejecución en Python, todas las consultas deben usar `asyncpg` dentro de repositorios que hereden de `BaseRepository` (`src/bot_tv/database/repositories/base.py`) empleando `self._with_retry(...)` para tolerar cortes o cierres de conexiones inactivas.
   - Lo que es de una cuenta se consulta con un `AccountContext` (`AccountDataRepository`). La cuenta y el canal salen de la sesión, nunca de la petición, y lo de otra cuenta responde 404 y queda en la auditoría.
   - Otro canal solo se acepta si la cuenta lo tiene abierto. Su comunidad, sus analíticas y el agente piden además que Twitch confirme, con la cuenta del streamer, que lo modera: `bot.moderated.open(...)` es la única puerta. Lo que se guarda de él vive solo en `visited_*`, siempre con la cuenta de la sesión. Nunca se lee de las tablas del canal propio (`chat_history`, `channel_users`, `stream_sessions`...): esas filas pueden ser de otra cuenta de la app.
   - De los dos canales, el propio y el abierto, el chat, los espectadores y los eventos se guardan solo en vivo, y los del otro nunca con la cuenta del bot.
   - Una tabla o columna nueva con datos de una cuenta se agrega a `own_data_repo.py` (exportar y borrar) y a `docs/database.md`.

3. **Estados de Ejecución (`APP_ENV=development` vs `APP_ENV=production`)**:
   - **`development` (por defecto en local)**: Orientado a red local (LAN `0.0.0.0:8080`), habilita certificados locales (`certs/*.pem`) para prueba de PWA en móvil, activa *live-reload* (`watchfiles`), desactiva caché agresiva de JS/CSS y mantiene el proceso encendido permanentemente (`IDLE_SHUTDOWN_SECONDS=0`).
   - **`production` (nube / servidor con Tailscale)**: Activa cabeceras HSTS (la cookie de sesión es `Secure` cuando la petición llega por HTTPS), delega TLS al proxy/Tailscale, habilita caché de activos estáticos, restringe el límite de clientes WebSocket (`MAX_WS_CLIENTS=3` para uso personal) y activa el auto-apagado bajo demanda cuando no hay usuarios conectados (`IDLE_SHUTDOWN_SECONDS=300`).

4. **Cuentas de la app, auditoría y secretos**:
   - Nadie entra sin una sesión. Una dirección pública nueva se agrega a la lista de `src/bot_tv/web/gate.py`, y solo si no entrega nada de nadie.
   - Todo se configura en la app (instalación, Configuración y Administración): queda prohibido pedir claves en `.env` o por consola. Los secretos se guardan con `Vault`, y la clave maestra nunca en la base.
   - Toda acción recibe su `Actor` y queda en la auditoría. Lo delicado usa `audit.action(...)`, que la registra antes de hacerla, y `require_confirmed`.
   - Si la app empieza a guardar algo más de una persona, cambia también el aviso de privacidad (`frontend/src/features/auth/privacy.tsx`), su fecha y `PRIVACY_VERSION`. A quien está en `forgotten_people` no se le guarda lo que escribe, en ninguna tabla.

5. **Cuentas de Twitch y ciclo de vida del bot**:
   - Las cuentas (bot y streamer) y sus tokens viven solo en la base de datos, cifrados, y se conectan desde Configuración.
   - La app funciona completa con la cuenta del streamer; la del bot es opcional (`Bot.separate_bot_id`). Los eventos de Twitch se piden con `channel_subscriptions` por una conexión de cada cuenta, no por conductos de la aplicación.
   - Un permiso nuevo se agrega a `src/bot_tv/auth/scopes.py` solo junto con la función que lo usa.
   - El servidor web abre siempre. El bot de cada cuenta lo controla `BotRuntime` (`src/bot_tv/runtime.py`), y todos ellos `Runtimes`: un endpoint que lo necesite usa `get_bot(request)` o `get_agent(request)`, que responden 503 si no está en marcha.
   - Ningún token, código o secreto puede llegar al navegador ni a los registros.

6. **Red Asíncrona y Seguridad de Datos**:
   - Prohibido realizar llamadas HTTP síncronas (`requests`, `urllib.request`) dentro del bucle de eventos asíncrono; utilizar siempre `get_http_client()` (`httpx.AsyncClient` compartido en `src/bot_tv/utils/network.py`).
   - Todo texto externo proveniente del chat o de usuarios de Twitch que se inyecte en herramientas del Agente IA (`src/bot_tv/agent/tools/`) debe pasar por `sanitize_untrusted_text`.
   - El agente usa solo las herramientas de la app. Las de la librería siguen cerradas (`_build_config` en `src/bot_tv/agent/client.py`).
