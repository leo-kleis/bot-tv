[![Version](https://img.shields.io/badge/version-1.0.0--beta.2-8b5cf6?style=flat-square)](#)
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
- Para cuentas, seguridad, privacidad y qué hacer si algo sale mal, consulta [docs/seguridad.md](docs/seguridad.md).
- Para la guía de despliegue en servidor / nube con **HTTPS** y **encendido bajo demanda (scale-to-zero)**, consulta [docs/deployment.md](docs/deployment.md).

---

## Características (`v1.0.0-beta.2`)

- **Dashboard Web & PWA Unificado**: Panel de administración visual en tiempo real adaptable a escritorio, tablet y móvil con soporte PWA. Incluye vistas de Chat, Stream, Comunidad, Analíticas enfocadas por sesión, Agente conversacional, Configuración y Administración, cada una con su dirección.
- **Instalación desde el navegador**: La base de datos, tu cuenta, la aplicación de Twitch, los correos y tu canal se configuran paso a paso en la app, sin escribir claves en archivos.
- **Cuentas propias**: Nadie entra sin una. Se entra con contraseña, Twitch o llave de acceso, y las demás personas con una invitación. Cada cuenta tiene su canal, su bot, su agente y sus datos, sin ver los de otra.
- **Administración y auditoría**: Quién hizo qué, con filtros y exportación, alertas por correo, registros técnicos y los ajustes del servidor.
- **Chat de otros canales**: Leer y escribir en cualquier canal, y moderar donde se es moderador. Lo que se guarda de ellos vence solo.
- **Cuentas de Twitch desde la app**: Basta con la del streamer, que se conecta en Configuración con el inicio de sesión de Twitch; la del bot es opcional. El servidor abre aunque falten, y el bot se inicia, reintenta y detiene sin afectar a la web.
- **Frontend en React**: TypeScript estricto, Tailwind y las piezas de `kleis-design-system`, empaquetado con Vite. Cada vista viene en su propio archivo y se descarga después de abrir la app, y hay HMR en desarrollo (`pnpm dev`).
- **Integración Twitch IRC y EventSub**: Conexión nativa con TwitchIO para responder comandos, moderar el chat, crear clips y capturar eventos del canal.
- **Analíticas de Stream en Tiempo Real**: Seguimiento de sesiones de directo, evolución de espectadores (`viewer_snapshots`), actividad de chat por intervalo, ranking de chatters por sesión, crecimiento diario de seguidores y desglose consolidado de eventos (`stream_events`).
- **Agente IA Conversacional**: Asistente inteligente integrado alimentado por Google Gemini con _function calling_, sanitización contra _prompt injection_, selector de modelo en línea y límite de contexto configurable en código (`AGENT_CONTEXT_LIMIT`).
- **Persistencia Híbrida de Alto Rendimiento**: Gestión de esquema con Prisma ORM y consultas asíncronas nativas en Python mediante `asyncpg` con reconexión automática ante cortes de red.
- **Secretos cifrados**: Los tokens y las claves se guardan en la base con AES-256-GCM. La clave maestra vive fuera de ella, protegida por Windows o por tu hosting.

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

### 2. Instalar dependencias y compilar

```bash
# Dependencias de Python
uv sync

# Dependencias de Node
pnpm install

# Compilar la interfaz hacia src/bot_tv/web/dist/
pnpm run build
```

### 3. Instalar desde el navegador

Necesitas una base de datos PostgreSQL vacía (por ejemplo, una gratuita en [Prisma Console](https://console.prisma.io/)) y su dirección de conexión.

1. Inicia la app con `uv run bot-tv` y abre `http://localhost:8080` en el mismo equipo (`https://` si tienes certificados en `certs/`).
2. Sigue los pasos: base de datos, tu cuenta, copia de la clave maestra, aplicación de Twitch, correos y tu canal. Cada uno explica de dónde sacar lo que pide.

Hasta que termines, cualquiera en tu red local puede abrir la instalación. Con `APP_ENV=production` pide antes un código, que queda en `~/.bot-tv/codigo.txt` o se define en `INSTALL_CODE`.

No hay que escribir claves en ningún archivo. Con la cuenta de tu canal la app ya funciona completa; la del bot es opcional, y se conecta en **Configuración, Twitch** si quieres que las respuestas y la moderación salgan con otro nombre.

En Linux, macOS o un hosting, la clave maestra y la base van en variables de entorno: consulta [docs/deployment.md](docs/deployment.md).

#### Si vienes de una versión anterior

- Aplica las migraciones (`pnpm run prisma:deploy`) antes de iniciar. Haz un respaldo antes.
- La primera vez, la app toma de tu `.env` la dirección de la base, la aplicación de Twitch y la clave de Gemini, y las guarda cifradas. Después puedes quitarlas de ese archivo, junto con `ENCRYPTION_KEY`, `WEB_ACCESS_TOKEN`, `BOT_ID`, `OWNER_ID` e `IRC_TOKEN`.
- Crea tu cuenta en los pasos de la instalación: tu historial, seguidores y apodos pasan a ella.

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

Con certificados en `certs/` (nombres terminados en `-key.pem` y `.pem`), la app abre con HTTPS y se puede instalar en el teléfono.

Para que el teléfono use siempre la misma dirección, aunque la app se abra en otro PC, elige una IP libre de tu red que el router no reparta (`<ip-fija>`). La toma el PC que tenga la app abierta, y la suelta al cerrarla:

```powershell
mkcert -install
mkcert -cert-file certs/bot-tv.pem -key-file certs/bot-tv-key.pem <ip-fija> localhost 127.0.0.1 ::1

# Una vez en cada PC, en una terminal abierta como administrador
pwsh -ExecutionPolicy Bypass -File extra/fixed_ip.ps1 -Address <ip-fija>
```

Después se entra a `https://<ip-fija>:8080`. Con `-Remove` se quita.

- **Otro PC con la misma base:** copia los dos archivos de `certs/`, en vez de crear otros. El teléfono confía en quien los firmó, que es el `mkcert` del primer PC. La clave (`-key.pem`) no se publica ni se envía por internet.
- **En el teléfono** se instala una vez `rootCA.pem`, de la carpeta que muestra `mkcert -CAROOT`. Nunca `rootCA-key.pem`.
- **Un PC a la vez:** si otro de la misma red ya la tiene abierta, la segunda lo avisa en la terminal y se cierra sin encender el bot.

### Entrar desde otro equipo

Se entra con la cuenta creada al instalar, y las demás personas con una invitación. Fuera del mismo equipo la app exige HTTPS: usa certificados propios, como arriba, o un proxy como [Tailscale](docs/deployment.md).

Si no puedes entrar, consulta [docs/seguridad.md](docs/seguridad.md#5-si-perdiste-el-acceso).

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
│   ├── features.md          # Herramientas y funcionalidades de la app
│   └── seguridad.md         # Cuentas, auditoría, privacidad y qué hacer si algo sale mal
├── extra/                   # Scripts auxiliares: base local, respaldo y diagnóstico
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
│       ├── accounts/        # Cuentas de la app: entrar, sesiones, llaves, avisos
│       ├── actions/         # Lógica de acciones, clips y moderación
│       ├── admin/           # Lectura de la auditoría y alertas
│       ├── agent/           # Integración con Google Gemini AI y herramientas
│       ├── audit/           # Registro sellado de lo que hace cada cuenta
│       ├── auth/            # Twitch y Google: permisos e inicio de sesión
│       ├── components/      # Componentes modulares y oyentes EventSub
│       ├── config/          # Clave maestra, cifrado y ajustes del servidor
│       ├── database/        # Repositorios y capas de datos (asyncpg)
│       ├── install/         # Instalación desde el navegador
│       ├── logs/            # Registros técnicos para Administración
│       ├── mail/            # Envío de correos con Gmail
│       ├── utils/           # Utilidades de red, seguridad, env y logging
│       ├── visited/         # Chat de otros canales
│       ├── web/             # Servidor Starlette/Uvicorn y Dashboard Web (PWA)
│       │   ├── api/         # Endpoints REST modulares
│       │   ├── dist/        # Bundle frontend generado por Vite (producción/local)
│       │   ├── server.py    # Configuración de app Starlette y middlewares ASGI
│       │   └── ws_handler.py# Manejador de conexiones WebSocket y eventos
│       ├── bot.py           # Instancia principal del Bot (TwitchIO)
│       ├── irc.py           # Conexión IRC de Twitch para presencia de sala
│       ├── main.py          # Entrypoint unificado de la Aplicación Web (bot-tv / bot-web)
│       ├── runtime.py       # Inicia, reintenta y detiene el bot de una cuenta
│       ├── runtimes.py      # Los bots de todas las cuentas
│       └── services.py      # Lo que comparte todo el servidor
├── Dockerfile               # Configuración de contenedor para despliegue
├── .env.example             # Variables opcionales del servidor
├── SECURITY.md              # Cómo avisar de una falla de seguridad
├── package.json             # Manifiesto y scripts Node.js (v1.0.0-beta.2)
└── pyproject.toml           # Configuración del proyecto Python (v1.0.0-beta.2)
```

---

## Licencia

Este proyecto se distribuye bajo la licencia MIT. Consulta el archivo [LICENSE](LICENSE) para más detalles.
