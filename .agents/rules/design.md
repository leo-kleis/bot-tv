---
trigger: always_on
glob: src/bot_tv/web/static/**
description: Punto de entrada de diseño de la interfaz web; redirige a design/ y al plugin kleis-design-system.
---

# Diseño de la interfaz web

Antes de crear, modificar o revisar cualquier cosa visible en `src/bot_tv/web/static/`, lee:

1. `design/brief.md`: usuario, tarea principal, sistema visual y entrega.
2. `design/rules.md`: reglas técnicas obligatorias del proyecto (breakpoints, layout, z-index, foco, overlays, movimiento).
3. `design/decisions.md`: desviaciones aceptadas respecto del plugin. No son hallazgos.

## Plugin `kleis-design-system`

El proyecto **conserva su identidad visual** (`src/bot_tv/web/static/css/variables.css`). No apliques los temas Neutral ni Backspace, no instales componentes de su registro y no uses sus plantillas.

Del plugin se usan las reglas y la auditoría:

| Momento | Skill |
|---|---|
| Pantalla o flujo nuevo | `kleis-design-system:design-define` (agrega la sección en `design/brief.md`) |
| Construir o modificar UI | `kleis-design-system:kleis-design-system`, solo sus módulos de reglas |
| Comentarios sobre un diseño | `kleis-design-system:design-feedback` |
| Antes de entregar | `kleis-design-system:design-audit` o el subagente `design-auditor` si tú construiste la UI |

Módulos que aplican: `governance`, `foundations` (con las desviaciones registradas), `accessibility`, `usability`, `patterns`, `layout`, `content`, `motion`, `data-viz`, `fluidity` y `performance`.

Apoyo opcional del plugin `design`: `accessibility-review`, `design-critique`, `ux-copy`, `design-handoff`. Sus recomendaciones no pasan por encima de este orden.

## Precedencia

1. Reglas `must` de accesibilidad y legales.
2. Necesidad del usuario final (`design/brief.md`).
3. Identidad y reglas propias (`variables.css`, `design/rules.md`).
4. Preferencias de quien pide el cambio.

## Auditoría

- Reporta antes de corregir (`GOV-008`) y cita id de regla, archivo y línea o captura (`GOV-007`).
- La evidencia va en `design/audits/<AAAA-MM-DD>-<alcance>/`.
- Con `design/brief.md` presente, un hook del plugin ejecuta `design-lint` tras cada edición y solo advierte. Las desviaciones están en `design/deviations.json`; revisa el resto.
- La auditoría en navegador requiere `playwright` y `@axe-core/playwright`: pide permiso antes de instalarlos; si no se instalan, declara esas reglas como no verificadas.

Si tu agente no tiene estos plugins, aplica igualmente los tres archivos de `design/` y WCAG 2.2 AA.
