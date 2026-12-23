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
   - `BotRuntime` (`src/bot_tv/runtime.py`) inicia, reintenta y detiene el bot aparte: el servidor web abre sin cuentas conectadas y sigue en pie si el bot falla.

---

## 2. Aplicación Web y Dashboard (`src/bot_tv/web/`)

### 2.1 Tecnologías y Arquitectura Frontend

- **React 19 + TypeScript + Tailwind, empaquetado con Vite 8** (código en `frontend/`):
  - Compila hacia `src/bot_tv/web/dist/` mediante `pnpm run build`.
  - **Una dirección por vista**: `/chat`, `/stream`, `/analiticas`, `/comunidad`, `/agente` y `/configuracion`. El servidor entrega la app en cualquiera de ellas, así que recargar conserva la vista.
  - **División de Código**: cada vista se descarga al abrirla. La carga inicial incluye el marco y el Chat; los gráficos solo llegan con Analíticas.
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
| **Chat** | `features/chat` | - Visualización de mensajes en tiempo real con avatares y colores contrastados con caché LRU.<br>- Renderizado de emotes (Twitch, BTTV y proxy FFZ).<br>- Iconos de rol antes del nombre (dueño, moderador, VIP, suscriptor y bot), con su tooltip.<br>- Menú contextual y soporte de teclado (`Enter`/`Space`) por mensaje y usuario.<br>- Eventos formateados: raids, subs, cheers de bits, canjes de puntos, predicciones, baneos y clips.<br>- Compositor unificado (`Composer`) con selector de cuenta emisora (Bot o Streamer).<br>- Menú popover de preferencias de visualización (`DisplaySettingsMenu.js`): tamaño de fuente compartido (`--font-size`) y filtro para ocultar bots.<br>- Botón de limpieza global de sala (`/clear`) con confirmación modal.<br>- Botón de clip instantáneo y atajo de teclado web **`F6`**.<br>- Panel lateral de presencia IRC (fijo en escritorio, drawer deslizable accesible con `inert` y foco en móvil/tablet/landscape). |
| **Stream** | `features/stream` | - Reproductor interactivo oficial embebido de Twitch.<br>- Modal accesible para edición de título y categoría con búsqueda reactiva.<br>- Desactivación automática inteligente en pantallas táctiles y móviles para optimizar batería y datos. |
| **Seguidores / Comunidad** | `features/community` | - Tarjetas de métricas: total de seguidores, altas y bajas en la sesión activa.<br>- Barra de progreso en vivo del proceso de sincronización con Twitch.<br>- Filtros combinables por texto (con debounce), rol, estado de seguimiento, historial de mensajes y rango de fechas.<br>- Tabla con paginación de 50 registros y cabeceras ordenables accesibles por teclado (`aria-sort`). |
| **Analíticas** | `features/analytics` | - Vista enfocada exclusivamente por sesión de transmisión (`stream_id`), sin selector de período general en la barra superior.<br>- Selector de intervalo de chat integrado en la cabecera de la tarjeta **Actividad del chat**.<br>- Tarjetas de resumen KPI consolidadas: duración, espectadores pico y promedio, mensajes totales y por minuto, total de eventos (con resumen descriptivo `events_detail` y desglose por recompensa para canjes de puntos), altas, bajas y balance neto de seguidores.<br>- Tarjeta interactiva **Balance de seguidores**: abre el panel lateral deslizable accesible `AnalyticsFollowersDrawer.js` con pestañas de filtrado (`Todos`, `Nuevos`, `Perdidos`), búsqueda en tiempo real por usuario y marcas temporales en formato `DD/MM/AA HH:MM:SS`.<br>- Drill-down interactivo mediante panel lateral deslizable accesible (`AnalyticsMessagesDrawer.js`): al pulsar una barra en **Actividad del chat** (intervalo `[since, until)` exacto) o un usuario en **Top 10 chatters** (`user_id`), abre la lista cronológica de mensajes de la sesión con paginación (`"Cargar más"`), filtro de texto rápido en cliente, marcas de tiempo en formato `DD/MM/AA HH:MM:SS` y aislamiento accesible (`inert`, `trapFocus`, cierre con `Escape` y retorno de foco).<br>- 4 gráficos interactivos con actualización incremental (`chart.update('none')`):<br>&nbsp;&nbsp;1. **Evolución de espectadores**: curva temporal de `viewer_snapshots` con interacción fluida por eje X (`mode: 'index'`, `intersect: false`), valores numéricos de minuto transcurrido en los ticks del eje X con título `'Tiempo transcurrido en el directo (min)'` y tooltip `Minuto X (HH:MM:SS)`.<br>&nbsp;&nbsp;2. **Actividad del chat**: barras interactivas con indicador visual (`.analytics-chart-hint`) y apertura del drawer por intervalo temporal.<br>&nbsp;&nbsp;3. **Top 10 chatters**: barras horizontales con indicador visual y apertura del drawer por usuario.<br>&nbsp;&nbsp;4. **Eventos del directo**: tarjeta de ancho completo (`.full-width`) organizada en 2 columnas en pantallas grandes (gráfico de rosca a la izquierda con segmentos por `reward_title` para canjes de puntos y panel expandido `.analytics-events-breakdown` a la derecha con pestañas accesibles WAI-ARIA `Cronología` por defecto y `Por tipo`, mostrando cada evento individual en su momento exacto `DD/MM/AA HH:MM:SS · Min X` así como el último momento por categoría, métricas y usuarios recientes). |
| **Agente IA** | `features/agent` | - Interfaz de chat directa con Google Gemini mediante compositor unificado (`Composer`).<br>- Selector inline de modelo IA directamente en la barra de entrada (aplica `POST /api/switch_model` de inmediato sin modal).<br>- Menú popover de preferencias de visualización (`DisplaySettingsMenu.js`): ajuste de tamaño de fuente compartido sin caja de vista previa redundante.<br>- Indicador en tiempo real de consumo de cuotas del modelo (RPM actual vs límite y cuenta regresiva de bloqueo).<br>- Botón para vaciar la memoria conversacional del agente y soporte multilínea (Enter para enviar, Shift+Enter para salto de línea).<br>- Límite de contexto en memoria configurable directamente en código mediante `AGENT_CONTEXT_LIMIT` en `src/bot_tv/agent/client.py`. |
| **Configuración** | `features/settings` | - Conectar, volver a conectar y desconectar las cuentas del bot y del streamer con el inicio de sesión de Twitch.<br>- Estado de cada cuenta: conectada, sin conectar, faltan permisos o sesión vencida.<br>- Estado del bot (en marcha, iniciando, detenido o con error), con su motivo y la opción de reintentar.<br>- Dirección de retorno para registrar en la consola de Twitch.<br>- Sin cuentas conectadas la app abre aquí, y las demás vistas dicen qué falta. |
| **Control de Sistema** | `features/shell` | - La pestaña Ajustes fue retirada de la barra principal para una navegación más ágil.<br>- La opción de **Apagar bot** y salida ordenada con confirmación modal se encuentra accesible en el popover del indicador de conexión (integrado mediante `StreamWidget.js` en `App.js`). |

---

## 3. Catálogo de la API REST (`src/bot_tv/web/api/`)

Todos los endpoints responden con formato estándar JSON: `{ "ok": true, "data": ... }` o `{ "ok": false, "error": ... }`.

### 3.1 Agente de IA (`agent.py`)

- `POST /api/talk`: Envía un mensaje al agente conversacional y devuelve la respuesta generada.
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
- `GET /api/avatar/{user_id}`: Redirección HTTP 302 hacia la URL de imagen de perfil de Twitch con validación estricta del host CDN (`static-cdn.jtvnw.net`).
- `GET /api/users/{username}/detail`: Ficha completa del usuario con roles, apodo, estado de baneo en Twitch y fechas de seguimiento.
- `GET /api/users/{username}/messages`: Historial paginado de mensajes de chat emitidos por el usuario con filtros de texto y fechas.

### 3.6 Analíticas de Stream (`analytics.py`)

- `GET /api/analytics/overview`: Resumen consolidado de métricas KPI para la sesión especificada (`?stream_id=`) o la más reciente (`?channel_id=`), incluyendo `duration_seconds`, `avg_viewers`, `peak_viewers`, `total_messages`, `messages_per_minute`, `total_events`, `event_summary` (agrupado por `event_type` y `reward_title`), `events_detail` (formateado en español con desglose por recompensa en canjes de puntos), `new_followers`, `lost_followers` y `net_followers`.
- `GET /api/analytics/stream_sessions`: Lista las sesiones de stream registradas (`?channel_id=`, `?limit=`).
- `GET /api/analytics/viewers_timeline`: Serie temporal de espectadores (`viewer_snapshots`) de una sesión (`?stream_id=`).
- `GET /api/analytics/chat_activity`: Volumen de mensajes y chatters únicos agrupados por intervalos de minutos (`?stream_id=`, `?channel_id=`, `?interval_minutes=`).
- `GET /api/analytics/top_chatters`: Ranking de usuarios más activos filtrado por sesión (`?stream_id=`) o por período si se omite (`?channel_id=`, `?period=24h|7d|30d|all`, `?limit=`).
- `GET /api/analytics/followers_growth`: Serie temporal histórica de nuevos seguidores y bajas agrupados por granularidad de calendario (`?channel_id=`, `?period=day|week|month`, `?since=`).
- `GET /api/analytics/followers_events`: Lista cronológica de eventos de alta (`follow`) y baja (`unfollow`) de seguidores ocurridos durante la sesión especificada (`?stream_id=`, requerido; `?channel_id=`, opcional), retornando `{ "events": [...], "new_count": int, "lost_count": int }`.
- `GET /api/analytics/stream_events`: Resumen y línea de tiempo de eventos ocurridos durante una transmisión (`?stream_id=`), con agrupación por tipo de evento y nombre de recompensa (`reward_title`) para canjes de puntos.
- `GET /api/analytics/messages`: Consulta paginada de mensajes de chat vinculados a una sesión (`?stream_id=`, requerido) con filtros opcionales de canal (`?channel_id=`), rango temporal semiabierto (`?since=`, `?until=`), usuario (`?user_id=`), límite (`?limit=`, por defecto 100, máx 200) y desplazamiento (`?offset=`). Devuelve `{ "messages": [...], "total": int, "has_more": bool }`.

### 3.7 Cuentas de Twitch y Bot (`accounts.py`)

- `GET /api/accounts`: Cuentas conectadas por rol (sin tokens), estado del bot, dirección de retorno y, si corresponde, por qué el servidor no deja cambiarlas.
- `POST /api/accounts/{role}/connect`: Prepara el inicio de sesión de una cuenta (`bot` o `broadcaster`) y devuelve la página de Twitch a la que hay que ir. El intento queda en una cookie cifrada `HttpOnly` de 10 minutos.
- `GET /api/auth/twitch/callback`: Retorno desde Twitch. Comprueba el intento, cambia el código por los tokens, guarda la cuenta y vuelve a `/configuracion` con el resultado.
- `POST /api/accounts/{role}/disconnect`: Detiene el bot, retira el permiso en Twitch y borra la cuenta.
- `POST /api/bot/start`: Inicia el bot, o lo reintenta de inmediato si esperaba para hacerlo.

Los endpoints que necesitan el bot responden `503` cuando no está en marcha. Su estado llega por WebSocket en el evento `bot_status`.

### 3.8 Sistema y Clips (`system.py`)

- `POST /api/create_clip`: Genera un clip instantáneo del directo en emisión a través de la API Helix de Twitch.
- `POST /api/exit`: Solicita el apagado ordenado de toda la aplicación.

---

## 4. Seguridad, Autenticación y Resiliencia

- **Middleware de Seguridad ASGI (`SecurityHeadersMiddleware`)**:
  - Inyecta cabeceras defensivas: `Content-Security-Policy` (solo scripts propios, el reproductor de Twitch en un marco y las imágenes de los CDN de Twitch, BetterTTV y FrankerFaceZ), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin` y `Strict-Transport-Security` en producción.
  - Validación estricta de cabecera `Host` contra el host configurado, localhost y dominios autorizados en `CORS_ORIGINS`.
  - Protección contra Cross-Site WebSocket Hijacking (CSWSH) y peticiones mutantes cross-origin mediante validación cruzada de `Origin`, `Host` y `Sec-Fetch-Site`, admitiendo orígenes de desarrollo local (incluido puerto Vite `5173`) en `APP_ENV=development`.
- **Autenticación Web y Flujo PWA (`WEB_ACCESS_TOKEN`)**:
  - Al recibir `?token=...`, valida la credencial con comparación de tiempo constante (`hmac.compare_digest`), asigna una cookie de sesión `HttpOnly; SameSite=Lax` (`bot_tv_token`) y emite una redirección HTTP 302 a la URL limpia sin parámetros de consulta para proteger las credenciales en el historial.
  - Rutas exentas públicas (`/api/health`, `/manifest.json`, `/sw.js`, `/favicon.ico` e iconos) para garantizar la instalación y ciclo de vida de la PWA.
- **Cifrado Simétrico y Rotación de Claves (`MultiFernet`)**:
  - Cifra tokens OAuth priorizando `ENCRYPTION_KEY` si está presente en el entorno, o derivando una clave vía HKDF a partir de `TWITCH_CLIENT_SECRET`.
  - Desencripta con tolerancia utilizando respaldos legacy (HKDF, PBKDF2HMAC con 600.000 iteraciones y SHA-256) y rota automáticamente tokens obsoletos a la clave activa.
- **Registros sin secretos**: el formateador de logs oculta tokens, códigos y claves de cada línea (`redact_secrets`), también los que TwitchIO incluye en sus errores.
- **Protección contra Prompt Injection**:
  - Las herramientas del agente IA (`src/bot_tv/agent/tools/`) sanitizan textos externos con `sanitize_untrusted_text` y marcan datos no confiables mediante delimitadores claros.
- **Validación de URLs de Medios y Avatares**:
  - El endpoint `/api/avatar/{user_id}` comprueba que el esquema sea `https` y el dominio pertenezca rigurosamente a `static-cdn.jtvnw.net`.
- **Reconexión Automática de Base de Datos**:
  - Los repositorios ejecutan sus consultas mediante `BaseRepository._with_retry`, reconstruyendo el pool `asyncpg` ante desconexiones transitorias de la base de datos serverless.
