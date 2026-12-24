# bot-tv

Dashboard web (PWA) y bot de Twitch con agente IA. Backend Python 3.14 (Starlette, TwitchIO, `asyncpg`), frontend React + TypeScript + Tailwind con Vite (`frontend/`), esquema de base de datos con Prisma.

Toda la configuración de agentes vive en `.agents/`. Este archivo solo redirige allí: no agregues reglas aquí.

## Reglas

@.agents/rules/importante.md

@.agents/rules/versionado.md

@.agents/rules/design.md

Las rutas dentro de las reglas son relativas a la raíz del repositorio. Una regla nueva se crea en `.agents/rules/` y se importa en esta lista, porque Claude Code no lee `.agents/` por sí solo.

## Hooks, MCP y skills

- Hooks: los scripts van en `.agents/hooks/` y se registran en `.claude/settings.json`, apuntando con `${CLAUDE_PROJECT_DIR}/.agents/hooks/<script>`.
- MCP: Claude Code solo lee `.mcp.json` en la raíz del repositorio; el código de servidores propios va en `.agents/mcp/`.
- Skills: Claude Code las lee desde `.claude/skills/<nombre>/`.
- Nunca escribas secretos en `.mcp.json` ni en `.claude/settings.json`: usa variables de entorno.

## Referencias (leer cuando haga falta)

- Comandos: `docs/comandos.md`
- Funcionalidades: `docs/features.md`
- Base de datos: `docs/database.md`
- Despliegue: `docs/deployment.md`
- Cuentas, seguridad y privacidad: `docs/seguridad.md`

## Verificación del código modificado

- Python: `uv run ruff check`, `uv run ruff format --check`, `uv run pyrefly check --min-severity warn`
- Frontend: `pnpm run typecheck`, `pnpm run lint`, `pnpm run format:check`, `pnpm run build`
