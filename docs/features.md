# Herramientas y Funcionalidades de bot-tv (`v1.0.0-beta.2`)

Documentación técnica consolidada de las capacidades, herramientas, componentes e interfaces de la aplicación `bot-tv`.

---

## 1. Visión General: Arquitectura 100% Web & PWA

`bot-tv` es una aplicación web interactiva (PWA) y bot de Twitch con integración de Inteligencia Artificial (Google Gemini), arquitectura dirigida por eventos (_event-driven_), analíticas de stream en tiempo real y persistencia en PostgreSQL mediante arquitectura híbrida (Prisma + `asyncpg`).

A partir de la versión **`1.0.0-beta.1`**, el proyecto unifica toda su operación en el **Dashboard Web / PWA** (`main.py`), prescindiendo del modo terminal heredado (CLI/REPL):

1. **Desacoplamiento y Control Multidispositivo (PWA)**:
   - Permite operar y moderar el stream desde ordenadores secundarios, tablets o teléfonos móviles mediante la red local (`https://<ip-host>:8080`) o desde la nube (`https://<tu-dominio>`), sin consumir recursos visuales en el monitor de transmisión ni depender de hooks globales del sistema operativo.
   - Implementa soporte PWA completo con `manifest.json` y `sw.js`, permitiendo su instalación como aplicación nativa en móviles y escritorio.

2. **Riqueza Interactiva, Multimedia y Analítica**:
   - Muestra avatares de usuarios, badges dinámicos de suscripción (T1/T2/T3, VIP, Mod, Bot), renderizado de emotes nativos de Twitch, BetterTTV y FrankerFaceZ.
   - Incluye reproductor de video en vivo de Twitch integrado, búsqueda visual con carátulas de videojuegos para cambio de categorías, paneles laterales deslizantes (_drawers_) con historial de mensajes y un módulo completo de **Analíticas de Stream** con gráficos interactivos (Recharts).

3. **Bucle Asíncrono Unificado y Cero Latencia**:
   - En `src/bot_tv/main.py`, el servidor web ASGI (Starlette + Uvicorn), el cliente del bot de Twitch (TwitchIO), el cliente IRC de presencia, el bus de eventos y el agente conversacional se ejecutan en el mismo loop de eventos, logrando una propagación instantánea por WebSocket.
   - `BotRuntime` (`src/bot_tv/runtime.py`) inicia, reintenta y detiene el bot de una cuenta aparte: el servidor web abre sin cuentas conectadas y sigue en pie si el bot falla.

4. **Una cuenta por persona**:
   - Cada cuenta de la app tiene su canal, su bot, su bus de eventos, su agente y sus datos (`Runtimes`, `src/bot_tv/runtimes.py`). La cuenta y el canal salen de la sesión, nunca del navegador, y las consultas exigen un `AccountContext`.
   - El bot de una cuenta corre mientras alguien de ella tiene la app abierta, y 5 minutos más. El de quien administra no descansa en `development`.
   - Cómo se entra, qué se registra y cómo se protege: [seguridad.md](seguridad.md).

---

## 2. Aplicación Web y Dashboard (`src/bot_tv/web/`)

### 2.1 Tecnologías y Arquitectura Frontend

- **React 19 + TypeScript + Tailwind, empaquetado con Vite 8** (código en `frontend/`):
  - Compila hacia `src/bot_tv/web/dist/` mediante `pnpm run build`.
  - **Una dirección por vista**: `/chat`, `/stream`, `/analiticas`, `/comunidad`, `/agente`, `/configuracion` y `/administracion`, y sus secciones (`/chat/otro`, `/configuracion/seguridad`). El servidor entrega la app en cualquiera de ellas, así que recargar conserva la vista.
  - **División de Código**: cada vista viene en su propio archivo. La carga inicial trae el marco, la vista abierta y Stream, que comparte con la cabecera la ventana de edición; las demás se descargan dos segundos después, para que cambiar entre ellas no espere a la red.
  - **Navegadores**: los que admite Tailwind 4 (Safari 16.4, Chrome 111 y Firefox 128, o posteriores).
  - **Versionado de la PWA**: `frontend/vite.config.ts` copia `frontend/public/` y escribe la versión en `sw.js`.
  - **Entorno de Desarrollo Rápido (`pnpm dev`)**: Vite Dev Server opera en el puerto `5173` con Hot Module Replacement (HMR) y reenvía transparentemente peticiones `/api` y `/ws` al backend en el puerto `8080`.
  - **Interfaz sin compilar**: si falta `dist/index.html`, el servidor responde 503 con un aviso que pide ejecutar `pnpm run build`.
  - **Caché Inteligente (`SmartCacheStaticFiles`)**: Aplica `Cache-Control: public, max-age=31536000, immutable` a los activos con hash generados por Vite, y revalidación en activos no versionados.
- **Datos**: TanStack Query para la API (`frontend/src/api/`, una función por endpoint) y Zustand para el estado en vivo (`frontend/src/live/`). Zod valida todo lo que llega.
- **WebSocket Reactivo (`frontend/src/live/connection.ts`)**:
  - Reconexión adaptativa con retroceso exponencial y reconexión proactiva en dispositivos móviles (`visibilitychange`, `online`, `pageshow`, `focus`).
  - Sincronización automática del buffer de eventos históricos al conectarse (`history_end`).
  - Se cierra al dejar la página, para no ocupar uno de los lugares de `MAX_WS_CLIENTS`.
- **Sistema de Diseño y Accesibilidad (`design/rules.md`)**:
  - Breakpoints mutuamente excluyentes:
    - Móvil vertical: `(max-width: 600px) and (min-height: 481px)`
    - Tablet vertical: `(min-width: 601px) and (max-width: 1024px) and (min-height: 481px)`
    - Escritorio: `(min-width: 1025px) and (min-height: 481px)`
    - Modo horizontal (Landscape): `(max-height: 480px)`
  - Cumplimiento WCAG 2.2: ventanas y paneles que retienen y devuelven el foco, uso completo con teclado (también el chat y los gráficos), y piso tipográfico mínimo de `11px`.

### 2.2 Pestañas y Componentes del Dashboard

| Pestaña / Vista | Carpeta (`frontend/src/`) | Funcionalidades Principales |
| --- | --- | --- |
| **Chat** | `features/chat` | - Visualización de mensajes en tiempo real con avatares y colores contrastados con caché LRU.<br>- Renderizado de emotes (Twitch, BTTV y proxy FFZ).<br>- Iconos de rol antes del nombre (dueño, moderador, VIP, suscriptor y bot), con su tooltip.<br>- Menú contextual y soporte de teclado (`Enter`/`Space`) por mensaje y usuario.<br>- Eventos formateados: raids, subs, cheers de bits, canjes de puntos, predicciones, baneos y clips.<br>- Barra para escribir (`Composer`), lista (`MessageList`) y fila de mensaje (`MessageFrame`) compartidas con Otro canal y con el Agente. Aquí la barra lleva el selector de cuenta emisora (Bot o Streamer).<br>- Menú popover de preferencias de visualización (`DisplaySettings`): tamaño de fuente compartido con el Agente y filtro para ocultar bots.<br>- Botón de limpieza global de sala (`/clear`) con confirmación modal.<br>- Botón de clip instantáneo y atajo de teclado web **`F6`**.<br>- Panel lateral de presencia IRC (fijo en escritorio y como panel deslizable en pantallas angostas o bajas). |
| **Otro canal** | `features/chat` (`/chat/otro`) | - Buscar un canal por su nombre o dirección, o volver a los últimos y a los que se moderan, con si están en vivo.<br>- Leer y escribir ahí con la cuenta propia. El rol (moderador, VIP, suscriptor o ninguno) se ve al entrar.<br>- Siendo moderador: borrar un mensaje, purgar y banear.<br>- Lo que cada persona escribió ahí mientras se tuvo abierto.<br>- Con un canal abierto, la opción **Otro canal** lleva su nombre, y al salir vuelve a decir Otro canal. Es uno solo para toda la app: Comunidad, Analíticas y Agente usan el mismo.<br>- Se guarda solo mientras está abierto y en vivo, y solo con la cuenta del streamer.<br>- El chat propio sigue recibiendo mensajes. Funciona también con la cuenta del bot sola. |
| **Stream** | `features/stream` | - Reproductor interactivo oficial embebido de Twitch.<br>- Modal accesible para edición de título y categoría con búsqueda reactiva.<br>- Desactivación automática inteligente en pantallas táctiles y móviles para optimizar batería y datos. |
| **Seguidores / Comunidad** | `features/community` | - Tarjetas de métricas: total de seguidores, altas y bajas en la sesión activa.<br>- Barra de progreso en vivo del proceso de sincronización con Twitch.<br>- Filtros combinables por texto (con debounce), rol, estado de seguimiento, historial de mensajes y rango de fechas.<br>- Tabla con paginación de 50 registros y cabeceras ordenables accesibles por teclado (`aria-sort`).<br>- **Otro canal** (`/comunidad/otro`): la comunidad del que está abierto, solo si se modera. Seguidores según Twitch, y mensajes y roles de lo guardado. Con más de 5.000 seguidores se listan los más recientes, y de los demás se dice que no hay dato. |
| **Analíticas** | `features/analytics` | - Vista enfocada exclusivamente por sesión de transmisión (`stream_id`), sin selector de período general en la barra superior.<br>- Selector de intervalo de chat integrado en la cabecera de la tarjeta **Actividad del chat**.<br>- Tarjetas de resumen KPI consolidadas: duración, espectadores pico y promedio, mensajes totales y por minuto, total de eventos (con resumen descriptivo `events_detail` y desglose por recompensa para canjes de puntos), altas, bajas y balance neto de seguidores.<br>- Tarjeta interactiva **Balance de seguidores**: abre un panel lateral con pestañas de filtrado (`Todos`, `Nuevos`, `Perdidos`), búsqueda en tiempo real por usuario y marcas temporales en formato `DD/MM/AA HH:MM:SS`.<br>- Detalle de mensajes en un panel lateral: al pulsar una barra en **Actividad del chat** (intervalo `[since, until)` exacto) o un usuario en **Top 10 chatters** (`user_id`), abre la lista cronológica de mensajes de la sesión con paginación (`"Cargar más"`), filtro de texto rápido en cliente y marcas de tiempo en formato `DD/MM/AA HH:MM:SS`.<br>- 4 gráficos interactivos, que también se recorren con el teclado:<br>&nbsp;&nbsp;1. **Evolución de espectadores**: curva temporal de `viewer_snapshots` por minuto transcurrido, con el valor y la hora de cada punto (`Minuto X (HH:MM:SS)`).<br>&nbsp;&nbsp;2. **Actividad del chat**: barras que abren los mensajes de su intervalo.<br>&nbsp;&nbsp;3. **Top 10 chatters**: barras horizontales que abren los mensajes de cada usuario.<br>&nbsp;&nbsp;4. **Eventos del directo**: tarjeta de ancho completo con un gráfico de rosca (segmentos por `reward_title` para canjes de puntos) y las pestañas `Cronología` y `Por tipo` (al lado en pantallas grandes, mostrando cada evento individual en su momento exacto `DD/MM/AA HH:MM:SS · Min X` así como el último momento por categoría, métricas y usuarios recientes).<br>- **Otro canal** (`/analiticas/otro`): los directos del que está abierto, solo si se modera. Dice cuánto se alcanzó a ver, corta la curva en los minutos sin datos y raya los intervalos sin escuchar. Sin eventos ni seguidores perdidos: Twitch no los da. |
| **Agente IA** | `features/agent` | - Conversación con Google Gemini, con la misma barra, lista y fila de mensaje del chat. El círculo de la barra elige por qué canal se pregunta: el propio, o uno donde se modera, que se abre al elegirlo. También se puede nombrar en la pregunta. La respuesta dice cuál consultó.<br>- Después de leer otro canal no cambia el título ni la categoría hasta limpiar la conversación: ahí hay textos de desconocidos.<br>- Selector de modelo IA en la franja de arriba (aplica `POST /api/switch_model` de inmediato sin modal).<br>- Menú popover de preferencias de visualización (`DisplaySettings`), con el mismo tamaño de fuente del chat.<br>- Consumo de cuotas del modelo, junto a su selector (RPM actual vs límite y cuánto falta si está bloqueado). En el teléfono se ve solo si hay que esperar.<br>- Botón para vaciar la memoria conversacional del agente y soporte multilínea (Enter para enviar, Shift+Enter para salto de línea).<br>- Límite de contexto en memoria configurable directamente en código mediante `AGENT_CONTEXT_LIMIT` en `src/bot_tv/agent/client.py`. |
| **Configuración** | `features/settings` | - **Cuenta**: correo y contraseña.<br>- **Seguridad**: llaves de acceso, dispositivos con su dirección, y dos refuerzos opcionales.<br>- **Twitch**: conectar y desconectar la cuenta del streamer, que basta para usar toda la app, y la del bot, opcional. Con el estado de cada una, y **Ayuda** con los pasos y la dirección de retorno.<br>- **Agente**: clave de Gemini, que no se vuelve a mostrar, y modelo.<br>- **Preferencias**: tamaño del texto, ocultar bots, qué se guarda de otros canales y las personas olvidadas.<br>- **Tus datos**: aviso de privacidad, exportar y borrar la cuenta. |
| **Administración** | `features/admin` | Solo la ve quien administra.<br>- **Actividad**: qué hizo cada cuenta, con filtros, detalle, exportación para Excel y comprobación de la auditoría.<br>- **Cuentas**: invitar, ver dispositivos, cerrar sesiones, suspender y reactivar.<br>- **Registros**: los técnicos del servidor, en vivo.<br>- **Alertas**: las que faltan por revisar, que llegan también por correo.<br>- **Servidor**: aplicación de Twitch, cuenta que envía los correos, dirección pública, plazos, contacto para datos personales, clave maestra y apagar. |
| **Entrada e Instalación** | `features/auth`, `features/install` | - Entrar, registrarse con una invitación, recuperar la contraseña y leer el aviso de privacidad. No descarga el código de la app.<br>- Instalar el servidor paso a paso desde el navegador. |
| **Control de Sistema** | `features/shell` | - Indicador de conexión en la cabecera, con el estado del servidor, del bot y del chat.<br>- Menú de la cuenta: Configuración, Administración y Cerrar sesión.<br>- **Apagar bot**, con confirmación, dentro del indicador. Solo quien administra. |

---

## 3. Catálogo de la API REST (`src/bot_tv/web/api/`)

Todos los endpoints responden con formato estándar JSON: `{ "ok": true, "data": ... }` o `{ "ok": false, "error": ... }`.

Salvo los de entrar, instalar, `GET /api/health` y `GET /api/privacy`, todos exigen una sesión y responden `401` sin ella. Trabajan siempre con el canal de la cuenta que pide. Solo los de `/api/channels/` y `POST /api/talk` aceptan otro, y tiene que ser el que está abierto. Lo que es de otra cuenta responde `404`, igual que lo que no existe.

### 3.1 Agente de IA (`agent.py`)

- `POST /api/talk`: Envía un mensaje al agente conversacional y devuelve la respuesta generada. Con `channel`, pregunta por el otro canal que está abierto y se modera.
- `POST /api/switch_model`: Cambia en caliente el modelo activo de Gemini.
- `POST /api/agent/clear`: Limpia el historial de turnos de memoria del agente.
- `GET /api/rpm`: Consulta el consumo de peticiones por minuto (RPM) y por día (RPD).
- `GET /api/models`: Lista los modelos Gemini disponibles, sus límites y su estado de habilitación.
  _(Nota: el límite máximo de turnos conversacionales en memoria se define directamente en código mediante la constante `AGENT_CONTEXT_LIMIT` en `src/bot_tv/agent/client.py`)._

### 3.2 Moderación en Twitch (`moderation.py`)

- `POST /api/moderation/ban`: Aplica baneo permanente a un usuario en Twitch mediante Helix API.
- `POST /api/moderation/unban`: Remueve la sanción o baneo a un usuario en Twitch.
- `POST /api/moderation/purge`: Aplica una purga de mensajes en la sala mediante un timeout de 1 segundo en Twitch.
- `POST /api/moderation/delete_message`: Elimina un mensaje puntual por su `message_id` o ejecuta una limpieza global de chat (`/clear`) únicamente cuando se envía `{ "clear_all": true }` de forma explícita.

### 3.3 Gestión de Stream e Información (`stream.py`)

- `GET /api/categories/search`: Busca videojuegos y categorías en Twitch (`?query=...`).
- `POST /api/stream/update_info`: Actualiza el título de la transmisión y/o el identificador de categoría en Twitch Helix.

### 3.4 Chat y Emotes (`chat.py`)

- `GET /api/chat_accounts`: Devuelve las cuentas autorizadas para emitir mensajes en el chat (Streamer o Bot).
- `POST /api/send_chat_message`: Envía un mensaje al chat en vivo de Twitch utilizando la cuenta elegida.
- `GET /api/emotes/ffz/{channel_id}`: Proxy inverso asíncrono con cliente `httpx.AsyncClient` compartido, control LRU de 50 entradas y expiración TTL (1 hora) hacia FrankerFaceZ.

### 3.5 Usuarios, Roles y Seguidores (`users.py`)

- `POST /api/sync_followers`: Inicia la sincronización en segundo plano de seguidores desde la API de Twitch.
- `POST /api/set_nickname`: Establece o borra el apodo local de un usuario.
- `POST /api/update_user_roles`: Actualiza manualmente los roles de un usuario en la base de datos (`bot`, `mod`, `vip`).
- `POST /api/sync_user_roles`: Consulta las APIs de Twitch en vivo y sincroniza los roles del usuario con la base de datos.
- `GET /api/users/search`: Autocompletado predictivo de usuarios en memoria.
- `GET /api/users`: Listado paginado de usuarios con filtros avanzados resueltos en `UserMemoryCache`. El conteo `total` excluye con precisión al streamer para reflejar fielmente la audiencia.
- `GET /api/avatar/{user_id}`: Redirección HTTP 302 hacia la URL de imagen de perfil de Twitch con validación estricta del host CDN (`static-cdn.jtvnw.net`). Sale de la base de datos, así que no necesita el bot, y el navegador la recuerda un día.
- `GET /api/users/{username}/detail`: Ficha completa del usuario con roles, apodo, estado de baneo en Twitch y fechas de seguimiento.
- `GET /api/users/{username}/messages`: Historial paginado de mensajes de chat emitidos por el usuario con filtros de texto y fechas.

### 3.6 Analíticas de Stream (`analytics.py`)

- `GET /api/analytics/overview`: Resumen consolidado de métricas KPI para la sesión especificada (`?stream_id=`) o la más reciente, incluyendo `duration_seconds`, `avg_viewers`, `peak_viewers`, `total_messages`, `messages_per_minute`, `total_events`, `event_summary` (agrupado por `event_type` y `reward_title`), `events_detail` (formateado en español con desglose por recompensa en canjes de puntos), `new_followers`, `lost_followers` y `net_followers`.
- `GET /api/analytics/stream_sessions`: Lista las sesiones de stream registradas (`?limit=`).
- `GET /api/analytics/viewers_timeline`: Serie temporal de espectadores (`viewer_snapshots`) de una sesión (`?stream_id=`).
- `GET /api/analytics/chat_activity`: Volumen de mensajes y chatters únicos agrupados por intervalos de minutos (`?stream_id=`, `?interval_minutes=`).
- `GET /api/analytics/top_chatters`: Ranking de usuarios más activos filtrado por sesión (`?stream_id=`) o por período si se omite (`?period=24h|7d|30d|all`, `?limit=`).
- `GET /api/analytics/followers_growth`: Serie temporal histórica de nuevos seguidores y bajas agrupados por granularidad de calendario (`?period=day|week|month`, `?since=`).
- `GET /api/analytics/followers_events`: Lista cronológica de eventos de alta (`follow`) y baja (`unfollow`) de seguidores ocurridos durante la sesión especificada (`?stream_id=`, requerido), retornando `{ "events": [...], "new_count": int, "lost_count": int }`.
- `GET /api/analytics/stream_events`: Resumen y línea de tiempo de eventos ocurridos durante una transmisión (`?stream_id=`), con agrupación por tipo de evento y nombre de recompensa (`reward_title`) para canjes de puntos.
- `GET /api/analytics/messages`: Consulta paginada de mensajes de chat vinculados a una sesión (`?stream_id=`, requerido) con filtros opcionales de rango temporal semiabierto (`?since=`, `?until=`), usuario (`?user_id=`), límite (`?limit=`, por defecto 100, máx 200) y desplazamiento (`?offset=`). Devuelve `{ "messages": [...], "total": int, "has_more": bool }`.

### 3.7 Cuentas de Twitch y Bot (`accounts.py`)

- `GET /api/accounts`: Cuentas conectadas por rol (sin tokens), estado del bot, dirección de retorno y, si corresponde, por qué el servidor no deja cambiarlas.
- `POST /api/accounts/{role}/connect`: Prepara el inicio de sesión de una cuenta (`bot` o `broadcaster`) y devuelve la página de Twitch a la que hay que ir. El intento queda en una cookie cifrada `HttpOnly` de 10 minutos.
- `GET /api/auth/twitch/callback`: Retorno desde Twitch. Comprueba el intento, cambia el código por los tokens, guarda la cuenta con su nombre y su foto, y vuelve a `/configuracion` con el resultado.
- `POST /api/accounts/{role}/disconnect`: Detiene el bot, retira el permiso en Twitch y borra la cuenta.
- `POST /api/bot/start`: Inicia el bot, o lo reintenta de inmediato si esperaba para hacerlo.

Los endpoints que necesitan el bot responden `503` cuando no está en marcha. Su estado llega por WebSocket en el evento `bot_status`.

### 3.8 Sistema y Clips (`system.py`)

- `POST /api/create_clip`: Genera un clip instantáneo del directo en emisión a través de la API Helix de Twitch.
- `POST /api/exit`: Solicita el apagado ordenado de toda la aplicación.

### 3.9 Cuentas de la app (`session.py`, `me.py`, `preferences.py`, `own_data.py`)

- `GET /api/session` y `POST /api/session/*`: entrar con contraseña, código, Twitch o llave; registrarse, confirmar el correo, recuperar la contraseña, confirmar quién eres y salir.
- `GET /api/me` y `POST /api/me/*`: correo, contraseña, refuerzos, dispositivos y llaves de acceso.
- `POST /api/me/export` y `POST /api/me/delete`: descargar un ZIP con todo lo propio, y borrar la cuenta.
- `GET|POST /api/preferences`, `POST /api/preferences/gemini`: preferencias y clave de Gemini.
- `GET /api/privacy`: lo que el aviso de privacidad dice de este servidor.

### 3.10 Chat de otros canales (`channels.py`)

- `GET /api/channels`: los favoritos, donde se modera, los últimos visitados y con qué cuenta se entraría.
- `POST /api/channels/{channel}/favorite`, `POST /api/channels/recent/clear`: marcar un favorito y vaciar los últimos visitados, sin borrar lo que se guardó de ellos.
- `GET /api/channels/{channel}/chatters`: quién está en el chat, solo donde se es moderador.
- `GET /api/channels/pictures/{user}`: la foto de una persona o un canal que la app no guarda.
- `POST /api/channels/open`, `POST /api/channels/leave`: entrar y salir. Hay uno abierto a la vez por cuenta.
- `POST /api/channels/{channel}/send`, `POST /api/channels/{channel}/moderation/{ban|purge|delete}`: escribir y moderar.
- `GET /api/channels/{channel}/people/{user}/messages`: lo que alguien escribió ahí.
- `GET /api/channels/{channel}/people`, `/people/{user}`: su comunidad, con los filtros y páginas de `GET /api/users`, y alguien de ella. Solo donde se modera.
- `GET /api/channels/{channel}/analytics/{overview|stream_sessions|viewers_timeline|chat_activity|top_chatters|messages|followers_events}`: lo mismo que `/api/analytics/`, del directo de ese canal. Un minuto sin datos llega como `null`, no como cero. Solo donde se modera.
- `GET|POST /api/preferences/channels`, `POST /api/people/{forget|remember}`: qué se guarda, y de quién no.

Lo que se escribe llega por WebSocket (`visit_status`, `visited_message`, `visited_delete`, `visited_clear`).

### 3.11 Administración (`admin/`)

Bajo `/api/admin/`, solo para quien administra; las demás cuentas reciben `403` y el intento queda anotado: `activity`, `accounts`, `alerts`, `logs` y `server`, con sus acciones. La cuenta que envía los correos se cambia en `/api/server/mail`.

---

## 4. Seguridad, Autenticación y Resiliencia

El detalle para quien administra está en [seguridad.md](seguridad.md).

- **Middleware de Seguridad ASGI (`SecurityHeadersMiddleware`)**:
  - Inyecta cabeceras defensivas: `Content-Security-Policy` (solo scripts propios, el reproductor de Twitch en un marco y las imágenes de los CDN de Twitch, BetterTTV y FrankerFaceZ), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin` y `Strict-Transport-Security` en producción.
  - Validación estricta de cabecera `Host` contra el host configurado, localhost y dominios autorizados en `CORS_ORIGINS`.
  - Protección contra Cross-Site WebSocket Hijacking (CSWSH) y peticiones mutantes cross-origin mediante validación cruzada de `Origin`, `Host` y `Sec-Fetch-Site`, admitiendo orígenes de desarrollo local (incluido puerto Vite `5173`) en `APP_ENV=development`.
- **Entrada (`src/bot_tv/accounts/`, `src/bot_tv/web/gate.py`)**:
  - `Gate` revisa la sesión antes que cualquier dirección o conexión en vivo. Lo público es una lista cerrada.
  - La cookie es `HttpOnly`, `SameSite` y, con HTTPS, `Secure` con prefijo `__Host-`. En la base queda solo la huella de la clave.
  - Contraseñas con Argon2id, llaves de acceso con WebAuthn, y una espera que crece con cada intento fallido, por cuenta y por dirección.
- **Cifrado (`src/bot_tv/config/vault.py`)**:
  - AES-256-GCM con claves derivadas de la clave maestra, que no está en la base. Cada valor queda atado a su fila y su campo.
  - Lo que cifró una versión anterior con `ENCRYPTION_KEY` se convierte solo al iniciar.
- **Auditoría (`src/bot_tv/audit/`)**: cada acción queda en una tabla que solo admite agregar, con un sello encadenado y una copia fuera de la base.
- **El agente solo usa las herramientas de la app**: las que trae la librería (archivos, terminal, páginas, tareas programadas) están cerradas, y su programa termina al responder cada pregunta.
- **Registros sin secretos**: el formateador de logs oculta tokens, códigos y claves de cada línea (`redact_secrets`), también los que TwitchIO incluye en sus errores.
- **Protección contra Prompt Injection**:
  - Las herramientas del agente IA (`src/bot_tv/agent/tools/`) sanitizan textos externos con `sanitize_untrusted_text` y marcan datos no confiables mediante delimitadores claros.
- **Validación de URLs de Medios y Avatares**:
  - El endpoint `/api/avatar/{user_id}` comprueba que el esquema sea `https` y el dominio pertenezca rigurosamente a `static-cdn.jtvnw.net`.
- **Reconexión Automática de Base de Datos**:
  - Los repositorios ejecutan sus consultas mediante `BaseRepository._with_retry`, reconstruyendo el pool `asyncpg` ante desconexiones transitorias de la base de datos serverless.
