# Guía de Despliegue con Tailscale, Prisma Console y Encendido Bajo Demanda

Esta guía detalla cómo operar **bot-tv (`v1.0.0-beta.2`)** aprovechando la infraestructura configurada:

1. **Base de datos lista en la nube**: Utiliza **Prisma Console (Prisma Postgres)**, por lo que **no se requiere base de datos adicional**. Tanto en modo `development` (local) como en `production` (servidor), la app lee de ahí sus datos y los secretos, que van cifrados.
2. **Acceso Privado con Tailscale (`tailscale serve`)**: Acceso restringido exclusivamente a tus dispositivos autorizados (PC y móvil), sin exponer puertos públicamente y con **certificado HTTPS válido automático (`https://<nodo>.<tailnet>.ts.net`)** para instalar la PWA en el móvil.
3. **Encendido bajo demanda (`APP_ENV=production`)**: Activación automática al acceder a la URL y apagado automático (`IDLE_SHUTDOWN_SECONDS=300`) tras 5 minutos de inactividad sin clientes WebSocket conectados.
4. **Compilación Frontend con Vite**: En despliegues de producción, los artefactos de la interfaz se generan mediante `pnpm run build` hacia `src/bot_tv/web/dist/`, sirviéndose con cabeceras de caché inmutable para activos versionados.

---

## 1. Perfiles de Ejecución: `development` vs `production`

El sistema define dos perfiles configurables mediante la variable `APP_ENV`:

| Característica        | `APP_ENV=development` (Local / LAN por defecto)                                                                      | `APP_ENV=production` (Servidor / Producción)                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Objetivo**          | Desarrollo y uso diario en PC o red local (LAN)                                                                      | Servidor remoto, VM privada con Tailscale o proxy inverso                             |
| **Frontend**          | Sirve `src/bot_tv/web/dist/` y lo recompila al cambiar `frontend/`; soporta Vite HMR (`pnpm dev` en puerto 5173) | Sirve exclusivamente el bundle compilado en `src/bot_tv/web/dist/` (`pnpm run build`) |
| **Certificados TLS**  | Detecta automáticamente `certs/*-key.pem` y `certs/*.pem` si existen para HTTPS en LAN                               | Delega TLS al proxy inverso (Tailscale Serve, Caddy, Nginx) y añade cabecera `HSTS`   |
| **Caché Estática**    | `no-cache` / revalidación en assets dinámicos                                                                        | Caché inmutable (`immutable, max-age=31536000`) para bundles con hash de Vite         |
| **Límite WebSocket**  | `MAX_WS_CLIENTS = 20` por cuenta (pruebas multidispositivo en LAN)                                                   | `MAX_WS_CLIENTS = 3` por cuenta (PC, móvil y uno más)                                 |
| **Auto-Apagado Idle** | `IDLE_SHUTDOWN_SECONDS = 0` (desactivado, permanece encendido)                                                       | `IDLE_SHUTDOWN_SECONDS = 300` (se apaga automáticamente tras 5 min sin clientes WS)   |
| **Instalación**       | Sin código, salvo que se defina `INSTALL_CODE` | Pide un código: `INSTALL_CODE`, o el de `~/.bot-tv/codigo.txt` |
| **Proxy Forwarding**  | Acepta `127.0.0.1,::1` por defecto                                                                                   | Configurable mediante `FORWARDED_ALLOW_IPS` para el proxy correspondiente             |

---

## 2. Preparación para Producción

Antes de ejecutar el servidor con `APP_ENV=production`, se debe compilar el frontend y asegurar las migraciones de base de datos:

```bash
# 1. Instalar dependencias
uv sync
pnpm install

# 2. Compilar el frontend optimizado con Vite
pnpm run build

# 3. Crear o actualizar las tablas
pnpm run prisma:deploy
```

`prisma:deploy` usa la base de la configuración del servidor. En un hosting, o antes de instalar, define `DATABASE_URL` en esa terminal y ejecuta `pnpm exec prisma migrate deploy`. La imagen de Docker no trae Prisma: aplica las migraciones desde tu equipo.

Si el servidor arranca sin haber ejecutado `pnpm run build`, responde 503 con un aviso en vez de la interfaz; la API sigue funcionando.

---

## 3. Instalar en un servidor remoto

Fuera de Windows, y en cualquier hosting, lo que sigue va en variables de entorno. Las tres primeras son secretos: guárdalas en la sección de secretos del hosting, no en un archivo del repositorio:

| Variable | Qué es |
| --- | --- |
| `DATABASE_URL` | Dirección de la base de datos PostgreSQL |
| `MASTER_KEY` | Clave maestra. Se crea con `uv run python extra/server_config.py new-key`. Guarda una copia: sin ella no se abre lo cifrado |
| `INSTALL_CODE` | Código que pide la instalación. Inventa uno largo, y quítalo al terminar |
| `CORS_ORIGINS` | Dirección del servidor, por ejemplo `https://bot.ejemplo.com`. Sin ella, la primera vez responde "Esta dirección no es de la app". Con Tailscale (`.ts.net`) no hace falta |

Además, dale un **disco que no se borre** y apunta ahí `BOT_TV_HOME`. En esa carpeta quedan la copia de la auditoría, que permite notar si alguien borró las filas más nuevas de la base, y los registros técnicos. Sin él, los dos se pierden cada vez que el servidor se reinicia o se apaga por inactividad; lo demás está en la base y no se afecta.

Después:

1. Inicia el servidor y ábrelo por su dirección **HTTPS**. Aparece la instalación.
2. Escribe el código y sigue los pasos: tu cuenta, la copia de la clave maestra, la aplicación de Twitch, los correos y tu canal.
3. En la [consola de Twitch](https://dev.twitch.tv/console/apps) y en Google Cloud, registra las direcciones de retorno que muestra cada paso. Tienen que ser idénticas, y con el dominio de tu servidor.

Si ya usabas la app en tu PC, el servidor puede usar **la misma base y la misma clave maestra**: descárgala en Administración, Servidor. Tu cuenta, tu canal y todo lo demás ya estarán ahí. No dejes los dos encendidos a la vez: cada uno escucharía tu canal y guardaría lo mismo dos veces.

### Acceso

- Nadie entra sin una cuenta. Las demás personas llegan con una invitación desde Administración, Cuentas.
- Fuera del mismo equipo, la app exige HTTPS y rechaza lo demás.
- Los enlaces de los correos llevan a la dirección pública, que se cambia en Administración, Servidor.
- Qué se registra, cómo recuperar el acceso y qué hacer si algo se filtra: [seguridad.md](seguridad.md).

### Redes de Confianza y Proxies (`FORWARDED_ALLOW_IPS`)

Detrás de un proxy, define `FORWARDED_ALLOW_IPS` con su dirección (por defecto `127.0.0.1,::1`). De ahí sale desde dónde se conecta cada persona, que se usa en la auditoría y para frenar los intentos de entrada. Si el proxy no envía `X-Forwarded-Proto`, la app creerá que no hay HTTPS y no dejará entrar.

Un intento de inicio de sesión en Twitch dura 10 minutos y sobrevive a un reinicio del servidor: puede apagarse por inactividad mientras estás allá.

### Cuánto aguanta

Medido el 24-12-2026 en un PC con un i5-6600K y 16 GB, con un canal de dos mensajes por segundo por cuenta, todas conectadas a la vez:

| Cuentas a la vez | Memoria | Procesador | Un mensaje tarda en aparecer |
| --- | --- | --- | --- |
| 1 | 127 MB | 1 % | 1 ms |
| 25 | 138 MB | 4 % | 1 ms |
| 100 | 167 MB | 10 % | 1 ms |

- A eso se suman unos **100 MB por cada cuenta que use el agente**, mientras tenga la app abierta: es el programa de la librería de Google. Con 16 GB, ese es el límite real.
- No incluye la demora de Twitch ni de la red.
- El plan gratuito de Prisma tiene un máximo de operaciones al mes. Administración, Servidor, muestra cuántas van.

---

## 4. Arquitectura de Despliegue con Tailscale y Encendido Bajo Demanda

### VM o Servidor Privado + `tailscale serve` + Activación por Socket (`systemd`)

Para mantener el consumo en cero mientras no se utiliza el dashboard, se puede combinar un socket de `systemd` con `tailscale serve`:

```mermaid
sequenceDiagram
    participant M as Dispositivo Móvil / PC (Tailscale)
    participant TS as Tailscale Serve (HTTPS :443)
    participant SD as systemd (Socket :8080)
    participant BOT as Proceso bot-tv (APP_ENV=production)
    participant DB as Prisma Console (PostgreSQL)

    Note over BOT: Estado inicial: APAGADO (0 MB RAM, 0% CPU)
    M->>TS: 1. Abre https://bot-tv.tu-tailnet.ts.net
    TS->>SD: 2. Conecta a 127.0.0.1:8080
    SD->>BOT: 3. systemd activa el proceso bot-tv
    BOT->>DB: 4. Conecta a Prisma Console, y a Twitch al entrar una cuenta
    M<<->>BOT: 5. Sesión activa en PWA con WebSocket
    M->>BOT: 6. Cierre de la PWA
    Note over BOT: Tras 300s sin conexiones WS, el proceso termina de forma limpia
    Note over SD: systemd queda a la espera de la siguiente conexión
```

#### Pasos de Configuración:

1. **Habilitar HTTPS en Tailscale**:
   En el panel de control de Tailscale (_DNS_ -> _HTTPS Certificates_), activa la opción de certificados. Luego, en el servidor:

   ```bash
   sudo tailscale serve --bg --https=443 http://127.0.0.1:8080
   ```

   Esto provee una URL con certificado Let's Encrypt válido (`https://<nombre-host>.<tailnet>.ts.net`), permitiendo la instalación de la PWA sin excepciones de seguridad.

2. **Unidad de Servicio Systemd (`/etc/systemd/system/bot-tv.service`)**:

   ```ini
   [Unit]
   Description=bot-tv Web App y Twitch Bot (On-Demand)
   After=network.target tailscaled.service

   [Service]
   Type=simple
   User=ubuntu
   WorkingDirectory=/home/ubuntu/bot-tv
   Environment="APP_ENV=production"
   Environment="WEB_HOST=127.0.0.1"
   Environment="WEB_PORT=8080"
   Environment="IDLE_SHUTDOWN_SECONDS=300"
   Environment="MAX_WS_CLIENTS=3"
   # DATABASE_URL y MASTER_KEY. Solo lo puede leer root: chmod 600
   EnvironmentFile=/etc/bot-tv.env
   ExecStart=/home/ubuntu/.local/bin/uv run --no-sync bot-tv
   Restart=no
   ```

3. **Activador de Socket (`/etc/systemd/system/bot-tv-proxy.socket`)**:
   Configurado con `systemd-socket-proxyd` para derivar el tráfico al servicio únicamente ante peticiones entrantes.
