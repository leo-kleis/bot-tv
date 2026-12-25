# Comandos (`v1.0.0-beta.2` — 100% Web App & PWA)

## Proyecto (Ejecución y Entornos `development` vs `production`)

- Inicia el bot y el Dashboard Web en **modo Desarrollo Local (`APP_ENV=development` por defecto)** (habilita certificados `certs/*.pem` para LAN/PWA y el nombre `bot-tv.local` en la red, *live-reload* de archivos estáticos, hasta 20 conexiones WS y sin auto-apagado por inactividad):
  ```bash
  uv run bot-tv
  # o su alias equivalente:
  uv run bot-web
  ```
- Inicia el bot y el Dashboard Web en **modo Producción (`APP_ENV=production`)** (pensado para Nube / Tailscale: caché de activos estáticos, cabeceras HSTS, máximo 3 clientes WS simultáneos y auto-apagado bajo demanda tras 300s sin usuarios conectados):
  ```bash
  APP_ENV=production uv run bot-tv
  ```
- Nada de la app se configura por comando: la base, tu cuenta, Twitch, los correos y las claves se definen al instalar, en el navegador, y se cambian en **Configuración** y **Administración**.

## Mise

```bash
mise install
mise use python@3.14
mise exec -- uv sync
mise exec -- uv run <comando>
```

## Uv (Gestor de dependencias Python)

- Instala y sincroniza dependencias del proyecto:
  ```bash
  uv sync
  ```
- Añade una dependencia:
  ```bash
  uv add <paquete>
  ```
- Añade una dependencia de desarrollo:
  ```bash
  uv add --dev <paquete>
  ```
- Elimina un paquete:
  ```bash
  uv remove <paquete>
  ```
- Ejecuta un comando en el entorno virtual:
  ```bash
  uv run <comando>
  ```

## Ruff (Linter & Formatter Python)

- Analiza problemas de linting en el proyecto:
  ```bash
  uv run ruff check
  ```
- Analiza problemas en una ruta específica:
  ```bash
  uv run ruff check <ruta>
  ```
- Autocorrige problemas detectados:
  ```bash
  uv run ruff check --fix
  ```
- Formatea el código:
  ```bash
  uv run ruff format
  ```
- Verifica el formato sin modificar archivos:
  ```bash
  uv run ruff format --check
  ```

## Pyrefly (Type Checker Python)

- Revisa tipos en modo estándar (falla ante errores de tipo):
  ```bash
  uv run pyrefly check
  ```
- Revisa tipos en modo estricto (muestra advertencias y falla ante warnings y errores):
  ```bash
  uv run pyrefly check --min-severity warn
  ```

## Prettier (Formatter Frontend)

- Formatea los archivos de `frontend/` (`.ts`, `.tsx`, `.css`, `.html`, `.json`):
  ```bash
  pnpm run format
  ```
- Verifica el formato de archivos de frontend sin modificar:
  ```bash
  pnpm run format:check
  ```
- Formatea una ruta específica:
  ```bash
  pnpm exec prettier --write <ruta>
  ```

## Oxlint & ESLint (Linters Frontend)

- Ejecuta `oxlint` y `eslint` en `frontend/`:
  ```bash
  pnpm run lint
  ```
- Ejecuta `oxlint` y `eslint` con corrección automática:
  ```bash
  pnpm run lint:fix
  ```
- Valida tipos de TypeScript en el proyecto:
  ```bash
  pnpm run typecheck
  ```

## Vite (Bundler & Servidor de Desarrollo Frontend)

- Compila y empaqueta el frontend (`React` + `TypeScript` + `Tailwind`) hacia `src/bot_tv/web/dist/`; cada vista queda en su propio archivo:
  ```bash
  pnpm run build
  ```
- Inicia el servidor de desarrollo de Vite con HMR y proxy hacia `127.0.0.1:8080`:
  ```bash
  pnpm run dev
  ```
- Previsualiza localmente el bundle de producción compilado:
  ```bash
  pnpm run preview
  ```

## Prisma (Gestión de Base de Datos en Prisma Console / PostgreSQL)

- Crea y aplica una nueva migración en desarrollo basándose en los cambios de `schema.prisma`:
  ```bash
  pnpm run prisma:migrate -- --name <nombre>
  ```
- Aplica las migraciones pendientes ya existentes en `prisma/migrations/` (sin prompts interactivos, ideal tras actualizar el repo o en producción):
  ```bash
  pnpm run prisma:deploy
  ```
- Sincroniza directamente el esquema `schema.prisma` con la base de datos sin crear historial de migraciones:
  ```bash
  pnpm run prisma:push
  ```
- Comprueba el estado del historial de migraciones de la base de datos:
  ```bash
  pnpm run prisma:status
  ```

## Lefthook (Git Hooks)

- Instala y activa los Git hooks locales en el repositorio:
  ```bash
  lefthook install
  ```
- Ejecuta manualmente las verificaciones de pre-commit en los archivos locales:
  ```bash
  lefthook run pre-commit
  ```
- Desactiva y remueve los Git hooks locales del repositorio:
  ```bash
  lefthook uninstall
  ```

## Gitleaks (Claves en el repositorio)

El repositorio es público. Lefthook lo ejecuta antes de cada commit y rechaza el que traiga una clave. La versión está fija en `.mise.toml`.

- Instala la versión del proyecto:
  ```bash
  mise install
  ```
- Revisa el historial completo, sin mostrar las claves que encuentre:
  ```bash
  mise x -- gitleaks git --redact --verbose .
  ```

Si marca un valor de ejemplo que no es una clave, agrega `gitleaks:allow` en un comentario de esa línea. Si es una clave real, cámbiala en el servicio que la entregó: borrarla del código no basta.

## Release-it (Gestión de Versiones)

- Incrementa la versión parche, crea el commit, tag de Git y sube los cambios:
  ```bash
  pnpm run release patch
  ```
- Incrementa la versión menor, crea commit, tag y push:
  ```bash
  pnpm run release minor
  ```
- Incrementa la versión mayor, crea commit, tag y push:
  ```bash
  pnpm run release major
  ```
- Simula el proceso de lanzamiento mostrando el diff y los comandos a ejecutar sin aplicarlos:
  ```bash
  pnpm run release -- --dry-run
  ```

## Scripts Utilitarios (`extra/`)

- Ejecuta un comando con la base real, sin escribir su dirección:
  ```bash
  uv run python extra/server_config.py run <comando>
  ```
- Usa otra dirección de la base, con la misma clave maestra ([seguridad.md](seguridad.md#si-cambia-la-dirección-de-la-base)):
  ```bash
  uv run python extra/server_config.py set-database
  ```
- Dice de dónde sale la configuración del servidor, sin mostrarla:
  ```bash
  uv run python extra/server_config.py status
  ```
- Crea una clave maestra, para los secretos de un hosting:
  ```bash
  uv run python extra/server_config.py new-key
  ```
- Respalda la base real completa, sin modificarla, y la carga en una base vacía ([seguridad.md](seguridad.md#7-respaldo-y-restauración)):
  ```bash
  uv run python extra/backup.py save
  uv run python extra/backup.py load <archivo>
  ```
- Crea una copia local de la base real en Docker, con datos de relleno y sin los tokens:
  ```bash
  uv run python extra/local_db.py setup
  ```
- Ejecuta un comando contra la copia local, sin claves reales:
  ```bash
  uv run python extra/local_db.py run <comando>
  ```
- Verifica la existencia y estructura de tablas en PostgreSQL:
  ```bash
  uv run python extra/run_migrations.py
  ```
