# Registro de decisiones de diseño

La entrada más reciente va primero. No se reescribe una entrada anterior: se agrega una nueva que
la reemplaza (GOV-005).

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
