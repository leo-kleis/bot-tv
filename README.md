[![Version](https://img.shields.io/badge/version-1.0.0--beta.1-8b5cf6?style=flat-square)](#)
[![Python](https://img.shields.io/badge/python-3.14-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![TwitchIO](https://img.shields.io/badge/twitchio-v3.3.2-9146FF?style=flat-square&logo=twitch&logoColor=white)](https://twitchio.dev/)
[![Node.js](https://img.shields.io/badge/node.js-v24.12.0-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/react-v19.3.1-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/vite-v8.4.5-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![uv](https://img.shields.io/badge/uv-0.13.7-DE5D43?style=flat-square)](https://docs.astral.sh/uv/)
[![pnpm](https://img.shields.io/badge/pnpm-v12.18.0-F69220?style=flat-square&logo=pnpm&logoColor=white)](https://pnpm.io/)
[![Prisma](https://img.shields.io/badge/prisma-v7.9.1-2D3748?style=flat-square&logo=prisma&logoColor=white)](https://www.prisma.io/)
[![License](https://img.shields.io/badge/license-MIT-4ba51c?style=flat-square)](LICENSE)

Aplicación Web interactiva (PWA) y Bot de Twitch con integración de Inteligencia Artificial (Google Gemini), arquitectura _event-driven_, analíticas de transmisión en tiempo real y persistencia híbrida en PostgreSQL (Prisma + `asyncpg`).

- Para una descripción detallada de todas las herramientas, endpoints y funcionalidades del sistema, consulta [docs/features.md](docs/features.md).
- Para el modelo relacional y flujo de migraciones, consulta [docs/database.md](docs/database.md).
- Para la guía de despliegue en servidor / nube con **HTTPS** y **encendido bajo demanda (scale-to-zero)**, consulta [docs/deployment.md](docs/deployment.md).

---

## Características (`v1.0.0-beta.2`)

- **Dashboard Web & PWA Unificado**: Panel de administración visual en tiempo real adaptable a escritorio, tablet y móvil con soporte PWA. Incluye vistas de Chat, Stream, Comunidad, Analíticas enfocadas por sesión, Agente conversacional y Configuración, cada una con su dirección.
- **Cuentas de Twitch desde la app**: Basta con la del streamer, que se conecta en Configuración con el inicio de sesión de Twitch; la del bot es opcional. El servidor abre aunque falten, y el bot se inicia, reintenta y detiene sin afectar a la web.
- **Frontend en React**: TypeScript estricto, Tailwind y las piezas de `kleis-design-system`, empaquetado con Vite. Cada vista viene en su propio archivo y se descarga después de abrir la app, y hay HMR en desarrollo (`pnpm dev`).
- **Integración Twitch IRC y EventSub**: Conexión nativa con TwitchIO para responder comandos, moderar el chat, crear clips y capturar eventos del canal.
- **Analíticas de Stream en Tiempo Real**: Seguimiento de sesiones de directo, evolución de espectadores (`viewer_snapshots`), actividad de chat por intervalo, ranking de chatters por sesión, crecimiento diario de seguidores y desglose consolidado de eventos (`stream_events`).
- **Agente IA Conversacional**: Asistente inteligente integrado alimentado por Google Gemini con _function calling_, sanitización contra _prompt injection_, selector de modelo en línea y límite de contexto configurable en código (`AGENT_CONTEXT_LIMIT`).
- **Persistencia Híbrida de Alto Rendimiento**: Gestión de esquema con Prisma ORM y consultas asíncronas nativas en Python mediante `asyncpg` con reconexión automática ante cortes de red.
- **Seguridad Criptográfica y MultiFernet**: Cifrado simétrico de tokens OAuth con rotación automática mediante `MultiFernet` (prioridad `ENCRYPTION_KEY` con fallback HKDF/PBKDF2/SHA-256 desde `TWITCH_CLIENT_SECRET`).

---

## Stack Tecnológico

- **Backend**: Python 3.14, [`TwitchIO v3.3.2`](https://twitchio.dev/), [`httpx`](https://www.python-httpx.org/) (gestión de paquetes y entorno con [`uv`](https://docs.astral.sh/uv/))
- **Linter, Formatter & Type Checker Python**: [`ruff`](https://docs.astral.sh/ruff/), [`pyrefly`](https://pyrefly.org/)
- **Frontend & Web Server**: [`React 19`](https://react.dev/) y TypeScript con [`Tailwind`](https://tailwindcss.com/), [`TanStack Query`](https://tanstack.com/query), [`Zustand`](https://zustand.docs.pmnd.rs/), [`React Router`](https://reactrouter.com/), [`Zod`](https://zod.dev/) y [`Recharts`](https://recharts.org/), empaquetado con [`Vite`](https://vitejs.dev/); [`Starlette`](https://www.starlette.io/), [`Uvicorn`](https://www.uvicorn.org/)
- **Gestión & Calidad Frontend**: Node.js v24, `pnpm` v12, `oxlint`, `eslint`, `prettier`, `typescript`
- **Base de Datos & ORM**: PostgreSQL, Prisma ORM v7, `asyncpg`

---

## Instalación y Configuración

### 1. Clonar el repositorio

```bash
git clone https://github.com/leo-kleis/bot-tv.git
cd bot-tv
```

### 2. Configurar variables de entorno

Copia la plantilla `.env.example` a `.env` y completa tus credenciales:

```bash
cp .env.example .env
```

### 3. Instalar dependencias y preparar el proyecto

```bash
# Instalar dependencias de Python
uv sync

# Instalar dependencias de Node/Frontend
pnpm install

# Compilar los bundles de frontend con Vite hacia src/bot_tv/web/dist/
pnpm run build

# Aplicar las migraciones de Prisma en PostgreSQL
pnpm run prisma:deploy
```

### 4. Conectar las cuentas de Twitch

La primera vez, la app abre en **Configuración** porque no hay cuentas conectadas.

1. Inicia la app con `uv run bot-tv` y ábrela en el mismo equipo (`localhost:8080`, con `https://` si tienes certificados en `certs/`).
2. En **Configuración**, abre **Ayuda**, copia la **dirección de retorno** y regístrala en la [consola de Twitch](https://dev.twitch.tv/console/apps), en _OAuth Redirect URLs_ de tu aplicación. Tiene que ser idéntica. Twitch exige HTTPS en las direcciones que no son `localhost`, y admite registrar varias: agrega la de cada dirección desde la que quieras conectar cuentas.
3. Presiona **Conectar** en **Streamer** y entra a Twitch con la cuenta de tu canal.
4. Si quieres que las respuestas y la moderación salgan con otro nombre, presiona **Conectar** en **Bot** y entra con esa cuenta. Tiene que ser moderadora de tu canal.

Con la cuenta del streamer la app ya funciona completa. Los tokens quedan cifrados en la base de datos y se renuevan sin intervención; si Twitch cierra una sesión, Configuración lo dice y permite conectarla otra vez.

#### Si vienes de una versión con `bot-setup`

- Aplica las migraciones (`pnpm run prisma:deploy`) antes de iniciar.
- Conecta tus cuentas una vez, como arriba: las filas anteriores no dicen cuál era el bot y se ignoran.
- Quita `BOT_ID`, `OWNER_ID` e `IRC_TOKEN` de tu `.env`: ya no se leen.

---

## Ejecución

### Modo Estándar (Backend + Frontend Compilado)

Inicia el servidor Web + Bot de Twitch (tanto `bot-tv` como `bot-web` apuntan al entrypoint unificado):

```bash
uv run bot-tv
# o equivalentemente:
uv run bot-web
```

El servidor entrega la interfaz compilada desde `src/bot_tv/web/dist/`. Si falta, responde con un aviso que pide ejecutar `pnpm run build`.

### Modo Desarrollo Frontend (Vite HMR)

Para iterar en componentes de interfaz con recarga instantánea:

```bash
# Terminal 1: Servidor ASGI backend
uv run bot-tv

# Terminal 2: Vite Dev Server (puerto 5173)
pnpm dev
```

Vite redirige transparentemente las rutas `/api` y `/ws` al backend en el puerto `8080`, mientras que el middleware ASGI permite el puerto `5173` cuando `APP_ENV=development`. Si hay certificados en `certs/`, ambos abren con `https://`. Para conectar cuentas de Twitch usa el puerto `8080`: es el que se registra como dirección de retorno.

### Base de datos local

`extra/local_db.py` trabaja con una copia local en Docker. De la base real solo lee, para el respaldo, y nunca copia los tokens; los comandos que ejecutas con `run` no reciben claves reales:

```bash
uv run python extra/local_db.py setup          # respaldo, carga y datos de relleno
uv run python extra/local_db.py run <comando>  # ejecuta un comando contra la copia
```

### HTTPS Local para PWA en Móvil / LAN

Si colocas tus certificados en el directorio `certs/` (con nombres terminados en `-key.pem` y `.pem`, por ejemplo generados con `mkcert` para la IP local de tu máquina), Uvicorn habilitará TLS automáticamente en modo `development` (`https://<ip-local>:8080`), permitiendo instalar la PWA en dispositivos móviles sin advertencias de seguridad.

### Autenticación Web y PWA

Si defines `WEB_ACCESS_TOKEN` en `.env`:

- Accede mediante `https://<ip-host>:8080/?token=TU_TOKEN`.
- El middleware valida el token, establece una cookie de sesión `HttpOnly; SameSite=Lax` y redirige a la URL limpia sin parámetros, impidiendo que el token quede expuesto en el historial.
- Las rutas `/api/health`, `/manifest.json`, `/sw.js`, `/favicon.ico` e iconos quedan exentas para posibilitar la instalación nativa como PWA.

---

## Calidad de Código y Formateo

```bash
# Linter y chequeo de estilo en Python
uv run ruff check
uv run ruff format --check

# Chequeo estático de tipos en Python
uv run pyrefly check --min-severity warn

# Linters de frontend (oxlint + eslint)
pnpm run lint

# Chequeo de formateo en frontend (prettier)
pnpm run format:check

# Chequeo estático de tipos en TypeScript
pnpm run typecheck
```

---

## Estructura del Proyecto

```
bot-tv/
├── .agents/                 # Reglas para agentes (CLAUDE.md redirige aquí)
├── design/                  # Brief, reglas y decisiones de diseño
├── docs/                    # Documentación técnica
│   ├── database.md          # Arquitectura híbrida y modelos de datos
│   ├── deployment.md        # Guía de despliegue Cloud (scale-to-zero + HTTPS)
│   └── features.md          # Herramientas y funcionalidades de la app
├── extra/                   # Scripts auxiliares: base local, diagnóstico y migración
├── frontend/                # Interfaz web (React + TypeScript)
│   ├── public/              # Service Worker, manifest e iconos
│   ├── src/
│   │   ├── api/             # Una función por endpoint, con su esquema
│   │   ├── app/             # Marco, rutas y direcciones
│   │   ├── components/      # Piezas compartidas (ui/: registro del plugin)
│   │   ├── features/        # Una carpeta por vista
│   │   ├── live/            # WebSocket y estado en vivo
│   │   └── styles/          # Tema
│   └── vite.config.ts       # Compilación y empaquetado
├── prisma/                  # Esquema Prisma y migraciones SQL
│   ├── migrations/
│   └── schema.prisma
├── src/
│   └── bot_tv/
│       ├── actions/         # Lógica de acciones, clips y moderación
│       ├── agent/           # Integración con Google Gemini AI y herramientas
│       ├── auth/            # Cuentas de Twitch, permisos e inicio de sesión
│       ├── components/      # Componentes modulares y oyentes EventSub
│       ├── database/        # Repositorios y capas de datos (asyncpg)
│       ├── utils/           # Utilidades de red, seguridad, env y logging
│       ├── web/             # Servidor Starlette/Uvicorn y Dashboard Web (PWA)
│       │   ├── api/         # Endpoints REST modulares
│       │   ├── dist/        # Bundle frontend generado por Vite (producción/local)
│       │   ├── server.py    # Configuración de app Starlette y middlewares ASGI
│       │   └── ws_handler.py# Manejador de conexiones WebSocket y eventos
│       ├── bot.py           # Instancia principal del Bot (TwitchIO)
│       ├── irc.py           # Conexión IRC de Twitch para presencia de sala
│       ├── main.py          # Entrypoint unificado de la Aplicación Web (bot-tv / bot-web)
│       └── runtime.py       # Inicia, reintenta y detiene el bot
├── Dockerfile               # Configuración de contenedor para despliegue
├── .env.example             # Plantilla de variables de entorno
├── package.json             # Manifiesto y scripts Node.js (v1.0.0-beta.2)
└── pyproject.toml           # Configuración del proyecto Python (v1.0.0-beta.2)
```

---

## Licencia

Este proyecto se distribuye bajo la licencia MIT. Consulta el archivo [LICENSE](LICENSE) para más detalles.
