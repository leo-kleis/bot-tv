# Brief de diseño: bot-tv

Actualizado: 2026-12-23 · Responsable: leo-kleis

## Para quién y para qué

- Quién es: el streamer y dueño del canal, que opera y modera su propio directo (supuesto)
- Con qué frecuencia lo usa: en cada transmisión; las analíticas, al terminar (supuesto)
- Contexto de uso: monitor secundario, tablet o teléfono (vertical y horizontal), con la atención repartida con el directo (supuesto)
- Necesidades de accesibilidad conocidas: ninguna conocida; se cumple WCAG 2.2 AA

### Tarea principal

Seguir y moderar el chat del directo sin perder eventos mientras se transmite (supuesto)

Éxito se mide por: responder o moderar un mensaje sin salir de la vista de chat (supuesto)

### Restricciones

- Legales: ninguna
- Marca: identidad propia de bot-tv (`src/bot_tv/web/static/css/variables.css`)
- Datos y técnica: eventos en vivo por WebSocket; máximo 3 clientes en producción; PWA instalable
- Plazos o alcance: no hay modo claro

## Base de esta app

- Sistema: propio, en vez del tema Base del plugin (`GOV-005`; ver [decisions.md](decisions.md))
- Identidad: superficies violeta oscuro, un acento morado y brillos suaves. El brillo se reserva para la acción principal, el estado de conexión, el foco y el hover; no para títulos, etiquetas ni tarjetas
- Acción principal: relleno `--accent-fill` con texto blanco; sobre rellenos claros, texto `--on-bright`
- Etiquetas: mayúscula inicial, 12 px y peso 600; las mayúsculas quedan solo para LIVE y las insignias cortas del panel "En canal" (MOD, VIP)
- Esquinas: `--radius` 14 px, `--radius-sm` 10 px, `--radius-xs` 8 px
- Superficie: web
- Plantilla: ninguna, porque el stack y la identidad no son los del plugin
- Módulos de reglas: governance, foundations, accessibility, usability, patterns, layout, content, motion, data-viz, fluidity, performance

### Entrega

- Stack: Preact + HTM + CSS propio + Chart.js, empaquetado con Vite
- Componentes del registro: no aplica
- Modos: oscuro (único modo)
- Densidad: compacta (supuesto)
- Texto: español de Chile, mayúscula inicial; números y fechas es-CL con reloj de 24 horas (`APP_LOCALE` en `lib/utils.js`)
- Logo: `src/bot_tv/web/static/icons/`
- Imágenes de referencia: ninguna

## Vistas por dispositivo

Tamaños a sostener: 320 px de ancho, 360x800, 768x1024, 1440x900 y horizontal 812x375. El layout de cada uno está en la sección 1 de [rules.md](rules.md).

## Pantallas

La tarea y el contenido de cada pestaña (Chat, Stream, Comunidad, Analíticas, Agente) están en [docs/features.md](../docs/features.md). Agrega aquí una sección solo para pantallas o flujos nuevos.

## Supuestos

- Los puntos marcados con "(supuesto)".

## Conflictos

- Ninguno abierto.

## Cambios

La entrada más reciente va primero (`GOV-005`).

### 2026-12-23 · Adaptación al plugin 0.26

Pedido por: leo-kleis.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| Texto blanco sobre `--accent`, `--danger` y `--alert-sub` reemplazado por `--accent-fill` con blanco o por `--on-bright` | `A11Y-013` | El contraste estaba bajo 4.5:1 |
| El punto LIVE y los avisos de conexión quedan fijos, sin pulso. Resuelve el conflicto de `pulse-live` | `FLU-019` | Nada se anima en reposo; el estado ya se lee en el texto y el color |
| Etiquetas en mayúscula inicial, menos brillos en textos y tarjetas, esquinas más contenidas | `CNT-005`, `FND-011` | Suavizar el estilo sin perder la identidad |
| Cada pestaña tiene `h1` y sus secciones `h2`; el título del navegador nombra la pestaña | `A11Y-004` | No había títulos de nivel 1 a 3 en las vistas |
| Textos que nombran en vez de narrar ("Editar título o categoría") | `CNT-026` | Menos lectura durante el directo |
| Números y fechas en es-CL | `CNT-013`, `CNT-017` | Confirmado por leo-kleis; antes era es-ES |
| Textos cortados o superpuestos: cabecera del chat, tarjetas de analíticas, pestañas del perfil y confirmaciones en teléfono; barra lateral y nombre del canal en horizontal | `A11Y-017` | A 320 px y en horizontal se perdía texto |
| Las confirmaciones nombran su acción ("Limpiar chat", "Banear usuario") | `CNT-026` | "Confirmar limpieza" no cabía y decía menos |
| El campo de chat ocupa una fila: el selector de cuenta es el avatar, con un separador, y el texto del campo nombra la cuenta. Crece hasta 3 líneas y luego se desplaza. El contador (`460/500`) aparece sobre el botón de enviar en los últimos 100 caracteres, pasa a ámbar en los últimos 30 y a rojo en el máximo | `LAY-020` | Más espacio para los mensajes |
| Los roles y el seguimiento en Comunidad y en el perfil dejan las etiquetas con caja: icono de color y texto. El corazón es el de seguir de Twitch y dice cuánto ha durado (`UserStatus.js`) | `FND-009`, `FND-011`, `FND-006` | Las etiquetas se veían genéricas |
| En el chat y en el panel "En canal", los roles son iconos antes del nombre (dueño, moderador, VIP, suscriptor, bot), con tooltip y texto para lectores de pantalla. Se quitan "(Visita)", la fecha entre paréntesis y las etiquetas MOD, VIP y SUB; el panel dice "Sigue desde 12/03/24" | `FND-009`, `FND-006`, `CNT-026` | El texto entre paréntesis era innecesario y repetía datos |
| La cabecera y el modal del stream conservan el título y la categoría al empezar el directo y al recargar. El modal toma los datos que lleguen mientras está abierto, quita de verdad la categoría en Twitch, avisa si la búsqueda no tiene resultados y abre la lista hacia arriba cuando no cabe | `FLU-001`, `A11Y-017` | La categoría salía vacía aunque en Twitch estuviera puesta |
| Analíticas: "En vivo" y los movimientos de seguidores son texto con icono, sin etiquetas; las iniciales de los avatares se leen; el título del panel no se corta | `FND-009`, `A11Y-013`, `A11Y-017` | Revisión de lo que faltaba |
| Los gráficos de Analíticas tienen nombre para lectores de pantalla; Comunidad ya no pide presionar un botón desactivado antes de la primera sincronización, y sus totales usan el formato es-CL | `CNT-026`, `CNT-013` | Revisión de lo que faltaba |
| A 320 px: las fechas de Comunidad y los botones de moderación del perfil pasan a dos filas, y "Agente IA" se lee completo | `A11Y-017` | Se cortaban o tocaban los bordes |
| El reproductor de Stream mantiene 16:9 | — | Quedaba más alto que el video y dejaba franjas negras |
| El panel "En canal" se cierra al tocar fuera, también sobre la cabecera y las pestañas | — | Solo cerraba con la X o Escape |
| "Ver usuarios en el chat" ya no desplaza el chat al abrir el panel, y desde otra pestaña lleva a Chat. En escritorio, con el panel a la vista, es solo un contador | `FLU-001` | El chat saltaba 280 px y el botón se encendía sin mostrar nada |
| Un tooltip propio para todos los controles que lo necesitan (`TooltipLayer`, con `data-tooltip`); reemplaza los `title` del navegador | `A11Y-019` | Pedido; los `title` no salían con teclado |
| Las alertas son una barra compacta con icono y mensaje, centrada sobre la cabecera, que es igual en todas las vistas, y de a una: las demás esperan, los fallos van primero y una repetida reemplaza a la anterior; sin franja lateral, caja de icono ni título "Error". Los avisos del chat (raid, suscripción) también pierden la franja | `FND-011`, `CNT-026` | Se veían genéricas; bajo las pestañas caían en medio del contenido de Analíticas y Comunidad |
| Las analíticas no se consultan con la pestaña del navegador oculta | `FLU-019` | Trabajo innecesario en segundo plano |
