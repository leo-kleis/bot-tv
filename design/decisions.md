# Registro de decisiones de diseño

La entrada más reciente va primero. No se reescribe una entrada anterior: se agrega una nueva que
la reemplaza (GOV-005).

Desde el 2026-12-23 los cambios de diseño se anotan en la sección "Cambios" de [brief.md](brief.md).
Aquí quedan solo las desviaciones respecto del plugin.

## 2026-12-23 · Desviaciones vigentes con React y las piezas del plugin

- Cambio: la interfaz pasó a React y usa las piezas del registro. Los nombres de las variables son los de Base; los valores son los de bot-tv. Esta tabla reemplaza a la de la entrada anterior:

| Regla | Alcance en bot-tv |
|---|---|
| `FND-013` | Los valores quedan fuera de los rangos sugeridos porque la paleta es la de bot-tv. Pasan los 112 pares de Base (`check-contrast.ts --app frontend/src/styles/index.css`) y los propios (`--palette design/contrast.json`) |
| `FND-009`, `FND-014` | Esquinas de 8, 10 y 14 px, letra Outfit y piso de 11 px |
| `FND-011` | Se mantienen el relleno en degradado de los botones, los brillos suaves y las superficies translúcidas, limitados a lo que dice "Base de esta app" en el brief |
| `FND-019` | Solo modo oscuro |
| `A11Y-019` | Hay tooltips en contadores que no reciben foco. Solo repiten un texto `sr-only`; nunca son la única fuente |
| `MOT-001`, `MOT-005` | Cambiar de vista tiene transición: la anterior se oscurece y las piezas de la nueva aparecen escalonadas, dentro de medio segundo. Lo pidió leo-kleis. Nada espera: un clic a mitad del cambio se obedece, y elegir otro directo o filtrar no repite la entrada. Con movimiento reducido queda solo el fundido |
| `FND-018` | La barra de escribir (`Composer`), los avisos (`Toaster`) y la foto de usuario (`UserAvatar`) son propios. `sonner` no muestra los avisos de a uno con los fallos primero, y la foto de la pieza `avatar` pide todas las imágenes a la vez |

- Ya no son desviaciones: `FND-001`, `FND-003`, `FND-020` (iconos lucide), `LAY-005` y `DVZ-008`.
- Piezas editadas en el proyecto, todas en `frontend/src/components/ui/`: el foco pasa de sombra a contorno en todas; `button` (variantes, tamaños y `blocked`), `select`, `input`, `textarea`, `tabs`, `switch`, `slider`, `popover`, `dropdown-menu`, `tooltip`, `dialog`, `alert-dialog` y `sheet` toman el aspecto de bot-tv; `avatar` y `chart` quedan solo con lo que se usa.
- Reglas: GOV-001, GOV-005, FND-025
- Por qué: migración completa del frontend, manteniendo el aspecto
- Pedido por: leo-kleis

## 2026-12-23 · Desviaciones vigentes con el plugin 0.26

- Cambio: el plugin pasó de 326 a 118 reglas y tiene un solo tema (Base). bot-tv mantiene su identidad propia. Esta tabla reemplaza a la de "Se conserva la identidad visual propia de bot-tv":

| Regla | Antes | Alcance en bot-tv |
|---|---|---|
| `FND-001` | igual | Los tokens son los de `variables.css`; no se escriben colores a mano |
| `FND-003` | `FND-003`, `FND-004`, `FND-005` | No existen los tokens `control`, `link` ni `input` |
| `FND-009`, `FND-014`, `FND-015` | igual | Radios, tipografía (Outfit) y espaciado propios; piso de 11 px |
| `FND-011` | igual | Se mantienen gradientes, brillos suaves y superficies translúcidas, limitados a lo que dice "Base de esta app" en el brief |
| `FND-018` | igual | Sin componentes del registro (no hay versión para Preact) |
| `FND-019` | igual | Solo modo oscuro |
| `FND-020` | igual | Iconos Font Awesome |
| `A11Y-019` | — | Hay tooltips en controles deshabilitados (Enviar, Clip, Stream) y en contadores que no reciben foco. Solo repiten lo que ya dice el nombre accesible, un texto `sr-only` o la cabecera; nunca son la única fuente |
| `LAY-005` | `FND-010` | Scrollbars propios |
| `DVZ-008` | `FND-016` | Paleta de gráficos propia (`chartTheme.js`) |

- Otras equivalencias: `FND-002` es ahora `PAT-001`, `FND-007` es `FND-014` y `GOV-011` es `GOV-005`. `GOV-007` y `GOV-008` (auditoría) ya no existen.
- El plugin ya no trae lint ni auditoría. `design/deviations.json` se eliminó (2026-12-23) porque ninguna herramienta lo leía; tampoco se leen los comentarios `design-lint-ignore`, y nada avisa si se escribe un color a mano: se revisa al construir.
- Reglas: GOV-001, GOV-005
- Por qué: el plugin cambió de enfoque y las referencias anteriores apuntaban a reglas y skills que ya no existen
- Pedido por: leo-kleis

## 2026-12-06 · Colores de la interfaz solo desde variables.css

- Cambio: los 290 colores escritos a mano en estilos, gráficos e `index.html` pasan a variables de `variables.css` (`var()` y, con opacidad, `color-mix(in srgb, var(--...) N%, transparent)`; en Chart.js, `cssVar` y `cssVarAlpha` de `chartTheme.js`). Los colores que no estaban en la paleta quedan como `--c-<tono>-<luminosidad>` en la sección "Paleta base". Ningún color cambió de valor. Reemplaza lo dicho para `FND-001` en la entrada "Se conserva la identidad visual propia de bot-tv": ya no hay deuda de colores literales y `design/deviations.json` no acepta `FND-001`, así que el lint marca cualquier color literal nuevo.
- Excepciones de una línea: `<meta name="theme-color">` en `index.html` (no acepta variables) con su comentario `design-lint-ignore FND-001`; el estilo crítico de `index.html` repite `--bg` y `--c-violet-578` porque se pinta antes de cargar `variables.css`.
- Reglas: FND-001, GOV-005, GOV-011
- Por qué: una sola fuente de colores; el código nuevo no puede volver a escribir colores a mano sin que el lint avise
- Pedido por: leo-kleis
- Plantilla: ninguna

## 2026-12-05 · Se conserva la identidad visual propia de bot-tv

- Cambio: el sistema visual es el de `variables.css`, no los temas del plugin `kleis-design-system`. Las reglas siguientes, propias de esos temas, no se reportan como hallazgos ni requieren comentarios `design-lint-ignore`:

| Reglas | Alcance en bot-tv |
|---|---|
| `FND-001` | Los tokens son los de `variables.css`. El código nuevo los usa; los colores literales ya existentes son deuda, no hallazgo |
| `FND-003`, `FND-004`, `FND-005` | No existen los tokens `control`, `link` ni `input` del plugin |
| `FND-009`, `FND-014`, `FND-015` | Radios, tipografía (Outfit) y espaciado propios; piso de 11 px |
| `FND-010` | Scrollbars personalizados |
| `FND-011` | Gradientes, brillos y superficies translúcidas |
| `FND-016` | Paleta de gráficos propia (`chartTheme.js`) |
| `FND-018` | Sin componentes del registro (no es React ni Angular) |
| `FND-019` | Solo modo oscuro |
| `FND-020` | Iconos Font Awesome |

- No cubierto: todas las reglas `A11Y` (el contraste se exige igual con los colores propios), `FND-002`, `FND-006`, `FND-007`, el piso de scroll visible en contenido desplazable y los demás módulos.
- Reglas: GOV-001, GOV-005
- Por qué: la interfaz ya tiene una identidad establecida y el plugin no ofrece un tema ni una plantilla para ella
- Pedido por: leo-kleis
- Plantilla: ninguna
