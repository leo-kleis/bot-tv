# Documentación de la Base de Datos

Este documento describe la arquitectura de la base de datos de **bot-tv**, su diseño relacional en **Prisma Postgres (Prisma Console)** y el flujo de trabajo para realizar modificaciones en el esquema.

---

## 1. Arquitectura Híbrida (Prisma Console + `asyncpg`)

El proyecto utiliza una arquitectura de base de datos dividida sobre **Prisma Postgres (Prisma Console)**:

1. **Gestión del Esquema y Migraciones (Prisma v7):**
   Toda la estructura física de la base de datos (tablas, claves primarias, claves foráneas e índices) se define y gestiona en el archivo [schema.prisma](../prisma/schema.prisma) usando TypeScript/Node.js.

2. **Ejecución y Consultas en Producción (Python + `asyncpg`):**
   El backend en Python se conecta directamente a PostgreSQL mediante la librería `asyncpg` y ejecuta sentencias SQL parametrizadas de alto rendimiento a través de los repositorios en `src/bot_tv/database/repositories/`, los cuales heredan de `BaseRepository` con soporte de reintentos automáticos (`_with_retry`) ante desconexiones transitorias. Los que tienen datos de una cuenta heredan de `AccountDataRepository` y exigen un `AccountContext` (`src/bot_tv/context.py`): ningún método recibe el canal.

3. **Caché en Memoria y Precarga Asíncrona (`UserMemoryCache`):**
   Para minimizar la latencia en el chat en vivo y en la búsqueda de usuarios, `UserMemoryCache` precarga en memoria en segundo plano durante el arranque los registros de usuarios y seguidores, permitiendo fallback transparente directo a PostgreSQL mientras la precarga completa su ejecución.

---

## 2. Modelos de la Base de Datos

### Tabla: `users`

Almacena la información global de los usuarios que interactúan con el bot.

- `user_id` (TEXT, PK): ID único de usuario de Twitch.
- `username` (TEXT, indexado): Nombre de usuario en minúsculas.
- `display_name` (TEXT): Nombre para mostrar en el chat.
- `nickname` (TEXT), `is_bot` (BOOLEAN): De antes de las cuentas. La app los pasa una vez a `account_people` y no los vuelve a usar. No se borran todavía: quien actualiza una base antigua los necesita para ese paso.
- `profile_image_url` (TEXT): URL de la imagen de perfil de Twitch.
- **Índices:** `idx_users_username` (`username`), `idx_users_username_lower` (`LOWER(username)`).

### Tabla: `channel_users`

Representa la relación de cada usuario con cada canal en el que el bot está activo, incluyendo su seguimiento y roles específicos del canal.

- `channel_id` (TEXT, PK): ID del canal (broadcaster) al que pertenece el usuario.
- `user_id` (TEXT, PK, FK): ID del usuario que apunta a `users.user_id`.
- `followed_at` (TIMESTAMPTZ): Fecha y hora en la que comenzó a seguir.
- `unfollowed_at` (TIMESTAMPTZ): Fecha y hora en la que dejó de seguir.
- `is_moderator` (BOOLEAN): Indica si es moderador en este canal específico.
- `is_vip` (BOOLEAN): Indica si tiene rango VIP en este canal específico.
- `is_subscriber` (BOOLEAN): Indica si está suscrito a este canal específico.
- `sub_tier` (TEXT): Nivel de suscripción (`"1000"` | `"2000"` | `"3000"`).
- `gifter_id` (TEXT): ID de usuario de quien regaló la suscripción.
- **Índices:** `idx_channel_users_followed` (`channel_id, followed_at DESC`), `idx_channel_users_unfollowed` (`channel_id, unfollowed_at DESC`), `idx_channel_users_gifter_id` (`gifter_id`).

Consultas analíticas asociadas:

- `AnalyticsRepository.get_followers_balance(start_at, end_at)`: calcula el recuento de nuevos seguidores (`followed_at`), bajas (`unfollowed_at`) y el balance neto dentro del intervalo temporal de una sesión de transmisión.
- `AnalyticsRepository.get_session_follower_events(stream_id)`: consulta los eventos individuales de alta (`follow`) y baja (`unfollow`) ocurridos durante la sesión mediante una unión `UNION ALL` y `LEFT JOIN users` acotada al intervalo `[started_at, COALESCE(ended_at, NOW())]` (coincidente con los límites temporales de `get_followers_balance`), devolviendo la lista cronológica de eventos (`events`), el recuento de altas (`new_count`) y de bajas (`lost_count`).

### Tabla: `chat_history`

Almacena el historial de mensajes de los canales.

- `id` (UUID, PK): Identificador único del mensaje.
- `channel_id` (TEXT): ID del canal donde se escribió el mensaje.
- `user_id` (TEXT, FK): ID del usuario que envió el mensaje (`users.user_id`).
- `message` (TEXT): Contenido del mensaje de chat.
- `timestamp` (TIMESTAMPTZ): Marca de tiempo del mensaje.
- `stream_id` (TEXT, nullable): Identificador de la sesión de stream activa cuando se envió el mensaje.
- **Índices:** `idx_chat_history_channel_user` (`channel_id, user_id`), `idx_chat_history_channel_ts` (`channel_id, timestamp DESC`), `idx_chat_history_stream_ts` (`stream_id, timestamp`).

A través de `AnalyticsRepository.get_session_messages(stream_id, since=None, until=None, user_id=None, limit=100, offset=0)`, se consultan mensajes vinculados a una sesión (`c.channel_id = $1 AND c.stream_id = $2`) uniendo `chat_history` con `users`, aplicando filtros de rango semiabierto `[since, until)` (`timestamp >= since` y `timestamp < until`) y usuario (`user_id`), devolviendo el recuento exacto (`total`), los registros paginados y el indicador booleano `has_more`.

### Tabla: `stream_sessions`

Registra cada sesión de transmisión en vivo del canal para el módulo de Analíticas.

- `stream_id` (TEXT, PK): Identificador único de la sesión de stream en Twitch.
- `channel_id` (TEXT): ID del canal.
- `title` (TEXT, nullable): Título del directo.
- `category_name` (TEXT, nullable): Categoría o juego transmitido.
- `is_live` (BOOLEAN): Indica si la sesión continúa en vivo.
- `started_at` (TIMESTAMPTZ): Fecha y hora de inicio del stream.
- `ended_at` (TIMESTAMPTZ, nullable): Fecha y hora de finalización del stream (`NULL` si continúa en vivo).
- `last_seen_at` (TIMESTAMPTZ): Última marca de tiempo de actividad registrada en la sesión.
- `peak_viewers` (INTEGER): Pico máximo de espectadores simultáneos alcanzado en la sesión.
- `close_reason` (TEXT, nullable): Motivo de cierre de la sesión (`stream_offline`, `stale_cleanup`, etc.).
- **Índice:** `idx_stream_sessions_channel_started` (`channel_id, started_at DESC`).

### Tabla: `viewer_snapshots`

Muestras periódicas de espectadores simultáneos asociadas a una sesión de transmisión.

- `id` (BIGINT, PK, Autoincremental).
- `stream_id` (TEXT, FK): Referencia a `stream_sessions.stream_id` (`ON DELETE CASCADE`).
- `channel_id` (TEXT): ID del canal.
- `viewer_count` (INTEGER): Cantidad de espectadores en el instante del muestreo.
- `recorded_at` (TIMESTAMPTZ): Marca de tiempo de la muestra.
- **Índice:** `idx_viewer_snapshots_stream_ts` (`stream_id, recorded_at DESC`).

A través de `AnalyticsRepository.get_viewer_stats(stream_id)`, se calculan de forma agregada el promedio de espectadores (`avg_viewers`), el pico máximo (`peak_viewers`) y el número de muestras (`sample_count`) de una sesión.

### Tabla: `stream_events`

Registro histórico de eventos ocurridos en el canal (raids, suscripciones, bits, canjes de puntos, predicciones, moderación).

- `id` (BIGINT, PK, Autoincremental).
- `stream_id` (TEXT, FK, nullable): Referencia a `stream_sessions.stream_id` (`ON DELETE SET NULL`).
- `channel_id` (TEXT): ID del canal.
- `event_type` (TEXT): Tipo de evento (`follow`, `raid`, `sub`, `sub_gift`, `sub_message`, `cheer`, `points_redeem`, `ban`, `unban`, `clip`, etc.).
- `event_data` (JSONB): Payload estructurado del evento en formato JSON.
- `timestamp` (TIMESTAMPTZ): Fecha y hora del evento.
- **Índices:** `idx_stream_events_stream_ts` (`stream_id, timestamp DESC`), `idx_stream_events_stream_type` (`stream_id, event_type`), `idx_stream_events_event_data_gin` (GIN sobre `event_data`).

A través de `AnalyticsRepository.get_stream_event_summary(stream_id)`, se agrupan los eventos por `event_type` y `reward_title` (extrayendo el nombre de la recompensa para `channel_points` mediante `event_data->>'reward_title'`), calculando el conteo total de eventos (`event_count`) y la métrica acumulada (`total_metric_value` para bits, espectadores de raids o costo de recompensas).

### Tabla: `tokens`

Las cuentas de Twitch conectadas desde Configuración, con sus tokens encriptados simétricamente con arquitectura de claves múltiples (`MultiFernet`). `TokenRepository` guarda también cada renovación que hace Twitch.

- `user_id` (TEXT, PK): ID de Twitch. Lo entrega Twitch al iniciar sesión.
- `username` (TEXT): Nombre de usuario.
- `token` (TEXT): Access token encriptado.
- `refresh` (TEXT): Refresh token encriptado.
- `account_id` (UUID, FK → `accounts.id`, opcional): Cuenta de la app a la que pertenece.
- `role` (TEXT, opcional): `bot` o `broadcaster`. Hay a lo más una por rol en cada cuenta de la app. Sin rol, la fila es anterior a Configuración y la app la ignora.
- `scopes` (TEXT[]): Permisos que dio la cuenta.
- `connected_at` (TIMESTAMPTZ, opcional): Cuándo se conectó.

#### Cifrado

Los tokens y todo secreto de la base se cifran con `Vault` (`src/bot_tv/config/vault.py`), AES-256-GCM con claves derivadas de la clave maestra del servidor. Cada valor queda atado a su fila y su campo: copiado a otro lugar, no abre.

La clave maestra y la dirección de la base no están en la base ni en el código. En Windows viven cifradas en `~/.bot-tv/server.json`, que solo abre la misma cuenta de Windows; en un hosting son las variables `MASTER_KEY` y `DATABASE_URL`. Lo que cifró una versión anterior de la app se convierte solo al iniciar.

### Tabla: `app_settings`

De antes de las cuentas: el modelo del agente, que pasa una vez a `accounts.agent_model`. Lo de todo el servidor está en `server_settings`, y el límite de contexto del agente en `AGENT_CONTEXT_LIMIT` (`src/bot_tv/agent/client.py`).

- `key` (TEXT, PK): Nombre de la configuración.
- `value` (TEXT): Valor de la configuración.

### Tabla: `api_consumption_log`

Historial de consumo y bloqueos de cuota del modelo LLM (Google Gemini).

- `id` (BIGINT, PK, Autoincremental).
- `model` (TEXT): Nombre del modelo consumido.
- `timestamp` (DOUBLE PRECISION): Fecha y hora en formato Unix epoch.
- `type` (TEXT): Tipo de registro (`request` o `block_<segundos>`).
- `account_id` (UUID, FK → `accounts.id`, opcional): Cuenta que consultó.
- **Índice:** `idx_api_consumption_ts` (`timestamp`).

### Cuentas de la app

Todo lo de una cuenta se borra con ella (`ON DELETE CASCADE`), y las relaciones incluyen la cuenta: la base rechaza, por ejemplo, una sesión con el dispositivo de otra persona.

| Tabla | Qué guarda |
|---|---|
| `accounts` | Correo (siempre en minúsculas), contraseña (Argon2id), refuerzos, preferencias y si es el dueño. Hay un solo dueño |
| `account_channels` | Canales que la cuenta demostró que son suyos. Uno solo es el que se muestra (`is_current`) |
| `account_sessions`, `account_devices` | Entradas abiertas y navegadores conocidos. De sus claves solo se guarda la huella |
| `account_passkeys` | Llaves de acceso: solo la parte pública |
| `account_secrets` | Claves de servicios externos, cifradas |
| `account_people` | Apodo y marca de bot que cada cuenta puso a una persona. Reemplaza a `users.nickname` y `users.is_bot` |
| `one_time_links` | Invitaciones, confirmaciones y recuperación. Sirven una vez; solo se guarda la huella |
| `sign_in_throttle` | Fallos seguidos al entrar, por cuenta y por dirección, sin que se pueda leer cuál |
| `visited_channels`, `visited_messages` | Chat de otros canales mientras la cuenta los tuvo abiertos y transmitían, con el rol de quien escribía. Se borra al vencer |
| `visited_streams`, `visited_samples` | Los directos de esos canales donde la cuenta modera. Cada muestra es un minuto escuchado, con sus espectadores |
| `favorite_channels` | Canales ajenos que la cuenta marcó como favoritos. No vencen |
| `forgotten_people` | Personas que pidieron no quedar guardadas. Se saltan al escribir en `chat_history`, `visited_messages` y `stream_events` |

### Servidor y auditoría

| Tabla | Qué guarda |
|---|---|
| `server_settings` | Ajustes de todo el servidor; los secretos, cifrados |
| `audit_log` | Lo que hace cada cuenta. Un disparador rechaza cambiar una fila, o borrarla antes de `expires_at`, y cada fila lleva un sello calculado con la anterior |
| `audit_checkpoint` | Hasta dónde se borró la auditoría por vencer |
| `alerts` | Avisos para quien administra |

Prisma no expresa algunas reglas (índices parciales, `NULLS NOT DISTINCT`, restricciones `CHECK` y el disparador): están escritas a mano al final de `prisma/migrations/20261223200000_add_app_accounts/migration.sql`.

---

## 3. Flujo para modificar o agregar tablas/columnas

### Paso 1: Modificar el esquema

Abre [schema.prisma](../prisma/schema.prisma) y realiza los cambios en los modelos correspondientes.

### Paso 2: Generar y aplicar la migración

#### A) Aplicar migraciones ya creadas en el repositorio (Recomendado tras cambios en `prisma/migrations/`)

```bash
pnpm run prisma:deploy
```

Usa la base real: la dirección sale de la configuración del servidor (`extra/server_config.py`).

#### B) Crear una nueva migración desde tu terminal local

```bash
pnpm run prisma:migrate -- --name <nombre_descriptivo_de_migracion>
```

Trabaja sobre la copia local (`extra/local_db.py`), nunca sobre la real: `prisma migrate dev` puede vaciar la base que usa.

#### C) Sincronizar directamente en desarrollo rápido

```bash
pnpm run prisma:push
```

También sobre la copia local.

### Paso 3: Decir de quién es

Una tabla o columna con datos de una cuenta va también en `_LISTINGS` (`src/bot_tv/database/repositories/own_data_repo.py`), para que la persona la exporte, y en `_CHANNEL_TABLES` si cuelga del canal, para que se borre con su cuenta. Si es privada, en `PRIVATE_TABLES` de `extra/local_db.py`.

### Paso 4: Sincronizar en la aplicación de Python

Actualiza las sentencias SQL en los archivos de repositorio dentro de `src/bot_tv/database/repositories/` y refleja cualquier cambio de modelo en este documento (`docs/database.md`).
