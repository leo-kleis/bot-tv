# Brief de diseño: bot-tv

Actualizado: 2026-12-05 · Responsable: leo-kleis

## Usuario final

- Quién es: el streamer y dueño del canal, que opera y modera su propio directo (supuesto)
- Con qué frecuencia lo usa: en cada transmisión; las analíticas, al terminar (supuesto)
- Contexto de uso: monitor secundario, tablet o teléfono (vertical y horizontal), con la atención repartida con el directo (supuesto)
- Necesidades de accesibilidad conocidas: ninguna conocida; se cumple WCAG 2.2 AA

## Tarea principal

Seguir y moderar el chat del directo sin perder eventos mientras se transmite (supuesto)

Éxito se mide por: responder o moderar un mensaje sin salir de la vista de chat (supuesto)

## Restricciones

- Legales: ninguna
- Marca: identidad propia de bot-tv (`src/bot_tv/web/static/css/variables.css`)
- Datos y técnica: eventos en vivo por WebSocket; máximo 3 clientes en producción; PWA instalable
- Plazos o alcance: no hay modo claro

## Decisiones de partida

- Sistema: propio (ni Neutral ni Backspace; ver [decisions.md](decisions.md))
- Superficie: web
- Plantilla: ninguna, porque el stack y la identidad no son los del plugin
- Módulos de reglas: governance, foundations, accessibility, usability, patterns, layout, content, motion, data-viz, fluidity, performance

## Entrega

- Stack: Preact + HTM + CSS propio + Chart.js, empaquetado con Vite
- Componentes del registro: no aplica
- Modo por defecto: oscuro (único modo)
- Densidad: compacta (supuesto)
- Tamaños a sostener: 320 px de ancho, 360x800, 768x1024, 1440x900 y horizontal 812x375
- Texto: español de Chile, mayúscula inicial, formatos es-CL (supuesto)
- Logo: `src/bot_tv/web/static/icons/`
- Imágenes de referencia: ninguna

## Pantallas

La tarea y el contenido de cada pestaña (Chat, Stream, Comunidad, Analíticas, Agente) están en [docs/features.md](../docs/features.md). Agrega aquí una sección solo para pantallas o flujos nuevos.

## Supuestos por confirmar

- Los puntos marcados con "(supuesto)".

## Conflictos abiertos

- Animaciones continuas (por ejemplo `pulse-live`, animación en `index.html`) frente a `FLU-019` (`must`: nada se anima en reposo). Opciones: animar solo mientras dura el estado en vivo o la carga, o reemplazar por un indicador estático con icono y texto.
