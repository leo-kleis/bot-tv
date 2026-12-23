# Diseño de la interfaz web

Antes de crear o modificar cualquier cosa visible en `frontend/src/`, lee:

1. `design/brief.md`: usuario, tarea principal, sistema visual, vistas y cambios.
2. `design/rules.md`: reglas técnicas obligatorias del proyecto (tamaños de pantalla, estructura de una vista, piezas, foco, capas, movimiento).
3. `design/decisions.md`: desviaciones aceptadas respecto del plugin. No son errores.

## Plugin `kleis-design-system` (0.26 o posterior)

La interfaz usa las piezas React de su registro, ya instaladas en `frontend/src/components/ui/`, con los valores de bot-tv (`frontend/src/styles/index.css`). La **identidad visual del proyecto se conserva** y está registrada como desviación (`GOV-005`): no vuelvas a los valores de Base ni uses sus plantillas para rehacer una vista.

- Una pieza que falta se instala desde el registro con aprobación del usuario (`pnpm dlx shadcn@4.23.0 add leo-kleis/kleis-design-system/<pieza>` desde `frontend/`) y se le da el aspecto de bot-tv en su propio archivo.
- Una pieza instalada es del proyecto: se corrige ahí, sin copias (`FND-025`).

El plugin ya no audita: la interfaz se construye bien desde el principio.

| Momento | Skill |
|---|---|
| Pantalla o flujo nuevo | `kleis-design-system:design-define` (agrega la sección en `design/brief.md`) |
| Construir, corregir o cambiar UI | `kleis-design-system:kleis-design-system`: sección 4 (reglas) y sección 5 (trabajar sobre lo que ya existe) |

Módulos que aplican: `governance`, `foundations` (con las desviaciones registradas), `accessibility`, `usability`, `patterns`, `layout`, `content`, `motion`, `data-viz`, `fluidity` y `performance`. Lee siempre completas `CNT-026` (textos), `LAY-020` (áreas) y `FND-025` (correcciones en el origen).

Apoyo opcional del plugin `design`: `accessibility-review`, `design-critique`, `ux-copy`, `design-handoff`. Sus recomendaciones no pasan por encima de este orden.

## Precedencia

1. Reglas `must` de accesibilidad y legales.
2. Necesidad del usuario final (`design/brief.md`).
3. Identidad y reglas propias (`frontend/src/styles/index.css`, `design/rules.md`).
4. Preferencias de quien pide el cambio.

## Al terminar un cambio visual

- Registra el cambio en la sección "Cambios" de `design/brief.md`: fecha, qué, reglas, por qué y quién lo pidió (`GOV-005`).
- Si agregas o cambias un color, declara el par texto/fondo en `design/contrast.json` y ejecuta, desde la raíz del repositorio, `node "<raíz del plugin>/scripts/check-contrast.ts" --palette design/contrast.json`. Todos los pares deben pasar.
- Ninguna herramienta avisa de colores escritos a mano: usa siempre las variables de `frontend/src/styles/index.css` y sus clases (`FND-001`).
- Si puedes abrir la app, mírala una vez en los tamaños de "Vistas por dispositivo" del brief. Di qué tamaños y vistas no revisaste.

Si tu agente no tiene estos plugins, aplica igualmente los tres archivos de `design/` y WCAG 2.2 AA.
