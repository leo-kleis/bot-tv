# Registro de decisiones de diseño

La entrada más reciente va primero. No se reescribe una entrada anterior: se agrega una nueva que
la reemplaza (GOV-005).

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
