# Diseño de la interfaz web

Antes de crear o modificar cualquier cosa visible en `src/bot_tv/web/static/`, lee:

1. `design/brief.md`: usuario, tarea principal, sistema visual, vistas y cambios.
2. `design/rules.md`: reglas técnicas obligatorias del proyecto (breakpoints, layout, z-index, foco, overlays, movimiento).
3. `design/decisions.md`: desviaciones aceptadas respecto del plugin. No son errores.

## Plugin `kleis-design-system` (0.26 o posterior)

El proyecto **conserva su identidad visual** (`src/bot_tv/web/static/css/variables.css`), registrada como desviación (`GOV-005`). No apliques el tema Base, no instales componentes de su registro (son React, Angular y Slint; aquí se usa Preact + HTM) y no uses sus plantillas.

El plugin ya no audita: la interfaz se construye bien desde el principio. De él se usan las reglas:

| Momento | Skill |
|---|---|
| Pantalla o flujo nuevo | `kleis-design-system:design-define` (agrega la sección en `design/brief.md`) |
| Construir, corregir o cambiar UI | `kleis-design-system:kleis-design-system`: sección 4 (reglas) y sección 5 (trabajar sobre lo que ya existe) |

Módulos que aplican: `governance`, `foundations` (con las desviaciones registradas), `accessibility`, `usability`, `patterns`, `layout`, `content`, `motion`, `data-viz`, `fluidity` y `performance`. Lee siempre completas `CNT-026` (textos), `LAY-020` (áreas) y `FND-025` (correcciones en el origen).

Apoyo opcional del plugin `design`: `accessibility-review`, `design-critique`, `ux-copy`, `design-handoff`. Sus recomendaciones no pasan por encima de este orden.

## Precedencia

1. Reglas `must` de accesibilidad y legales.
2. Necesidad del usuario final (`design/brief.md`).
3. Identidad y reglas propias (`variables.css`, `design/rules.md`).
4. Preferencias de quien pide el cambio.

## Al terminar un cambio visual

- Registra el cambio en la sección "Cambios" de `design/brief.md`: fecha, qué, reglas, por qué y quién lo pidió (`GOV-005`).
- Si agregas o cambias un color, declara el par texto/fondo en `design/contrast.json` y ejecuta, desde la raíz del repositorio, `node "<raíz del plugin>/scripts/check-contrast.ts" --palette design/contrast.json`. Todos los pares deben pasar.
- Ninguna herramienta avisa de colores escritos a mano: usa siempre variables de `variables.css` (`FND-001`).
- Si puedes abrir la app, mírala una vez en los tamaños de "Vistas por dispositivo" del brief. Di qué tamaños y vistas no revisaste.

Si tu agente no tiene estos plugins, aplica igualmente los tres archivos de `design/` y WCAG 2.2 AA.
