# Reglas técnicas de la interfaz

Reglas propias de bot-tv para `frontend/src/`. Se leen junto con [brief.md](brief.md) y [decisions.md](decisions.md). Complementan al plugin `kleis-design-system`; si una regla de aquí es menos estricta que una `must` de accesibilidad del plugin, gana la del plugin.

## 1. Tamaños de pantalla

Cuatro escenarios que **se excluyen entre sí**: nunca se aplican dos a la vez.

| Variante | Condición | Distribución |
|---|---|---|
| `phone:` | hasta 600 px de ancho y 481 px o más de alto | Cabecera, vista y pestañas al pie. Paneles laterales a pantalla completa |
| `tablet:` | 601 a 1024 px de ancho y 481 px o más de alto | Cabecera, pestañas y vista. "En canal" se abre como panel |
| `desktop:` | 1025 px o más de ancho y 481 px o más de alto | Igual que tablet, con "En canal" fijo (270 px) junto al chat |
| `short:` | hasta 480 px de alto, a cualquier ancho | Teléfono en horizontal: cabecera de 44 px y pestañas a la izquierda |

- `slim:` es la parte angosta de `phone:` (hasta 480 px) y se suma a ella, solo para achicar.
- Las variantes se definen una vez, en [index.css](../frontend/src/styles/index.css). Si cambia el comportamiento y no solo el estilo, usa `useScreen()` ([use-screen.ts](../frontend/src/hooks/use-screen.ts)), que tiene las mismas condiciones.
- No uses `sm:`, `md:` ni `lg:` en las vistas: se activan también en horizontal y chocan con `short:`.
- Un componente que depende del ancho de su contenedor y no de la pantalla (tarjetas, tablas que se apilan) usa `@container`.
- En una grilla con `fr`, calcula el ancho de la columna más angosta antes de elegir el corte: una fecha necesita 140 px y un selector 120 px. Los hijos llevan `min-w-0`.

Toda vista se prueba en los cuatro escenarios y a 320 px de ancho (`A11Y-017`): sin textos cortados, sin desplazamiento horizontal y con una sola barra de desplazamiento.

## 2. Estructura de una vista

Cada vista vive en `frontend/src/features/<nombre>/` y exporta `View` en su `index.ts`. Fuera de su carpeta solo se importa desde ese `index.ts`.

- Llena su contenedor (`h-full`), se desplaza por dentro (`min-h-0 flex-1 overflow-y-auto`) y deja fijas sus barras (`shrink-0`).
- No escribe el `h1`: lo pone el marco de la app con el título de la ruta. Sus secciones empiezan en `h2`.
- No consulta con `fetch`: usa las funciones de `frontend/src/api/`. Lee el estado en vivo con `useLive(selector)`, pidiendo la parte más chica que necesita.
- Tiene sus tres estados: cargando, vacío y con error (`LoadingState`, `EmptyState`, `ErrorState`).

## 3. Piezas

- Primero lo que existe en `frontend/src/components/`; después, el registro del plugin (se instala con aprobación); al final, algo nuevo.
- Las piezas instaladas están en `components/ui/` con el aspecto de bot-tv ya puesto. Un cambio que sirve a todas las vistas se hace ahí, en su variante; nunca con una copia al lado.
- Paneles, confirmaciones y selectores pasan por `Drawer`, `ConfirmDialog` y `SelectField`: ya resuelven Escape, botón atrás, foco y tocar fuera.
- Iconos de `lucide-react`, con `aria-hidden="true"` cuando hay texto o nombre accesible.

## 4. Colores, letra y medidas

- Colores solo desde las variables de [index.css](../frontend/src/styles/index.css), con sus clases (`bg-panel`, `text-soft-foreground`). Con opacidad: `bg-foreground/6`. Un color nuevo declara sus pares en [contrast.json](contrast.json).
- El texto nunca baja de **11 px** (`text-micro`). El chat y el agente usan `text-reading`, que sigue el tamaño elegido por la persona.
- En `short:`, rellenos de 6 a 8 px y separaciones de 4 a 8 px.

## 5. Teclado, foco y tacto

- El foco lo dibuja [base.css](../frontend/src/styles/base.css) con `outline`, que también se ve en alto contraste. No se quita con `outline-none` salvo que el contenedor lo dibuje, como hace `Composer`.
- Zona de toque de 44 px en teléfono para las acciones frecuentes y 24 px como mínimo absoluto (WCAG 2.2, 2.5.8).
- Un botón que no se puede usar ahora y tiene un motivo que explicar va con `blocked` y su tooltip, no con `disabled`: así recibe el foco.
- Pestañas con el patrón de WAI-ARIA: una sola parada de Tab y flechas, Inicio y Fin para moverse. Las internas usan `Tabs`.
- Los avisos usan `role="status"`; solo los fallos usan `role="alert"`.

## 6. Lo que se abre encima

- Todo lo que se abre sobre la vista se cierra con Escape, con el botón atrás y tocando fuera, y devuelve el foco a donde estaba. `useBackToClose(open, onClose)` conecta el botón atrás; las piezas compartidas ya lo llaman.
- Orden de capas: contenido, pestañas (`z-10`), cabecera (`z-20`), paneles, menús y ventanas (`z-50`, en el orden en que se abren) y avisos (`z-60`). No se inventan otros valores; dentro de una tarjeta, de 1 a 5.

## 7. Movimiento y preferencias del sistema

- Nada se anima en reposo (`FLU-019`): en vivo o sin conexión se muestran fijos, con texto y color. La animación continua queda para lo que está cargando.
- Una vista nueva escalona sus bloques con `appear-children` en el contenedor, o `appear-N` en un bloque suelto: hasta seis lugares, nunca filas ni mensajes.
- `prefers-reduced-motion` ya está resuelto en `index.css` y en las piezas. No agregues animaciones en JavaScript sin respetarlo.
- El texto se puede seleccionar. `select-none` solo en botones, pestañas y contadores.
