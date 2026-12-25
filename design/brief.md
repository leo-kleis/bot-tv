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
- Marca: identidad propia de bot-tv (`frontend/src/styles/index.css`)
- Datos y técnica: eventos en vivo por WebSocket; máximo 3 clientes en producción; PWA instalable
- Plazos o alcance: no hay modo claro

## Base de esta app

- Sistema: las piezas y los nombres de variables de Base, con los valores de bot-tv (`GOV-005`; ver [decisions.md](decisions.md))
- Identidad: superficies violeta oscuro, un acento morado y brillos suaves. El brillo se reserva para la acción principal, el estado de conexión, el foco y el hover; no para títulos, etiquetas ni tarjetas
- Acción principal: relleno `bg-primary-fill` con texto blanco; sobre rellenos claros, texto `--background`
- Etiquetas: mayúscula inicial, 12 px y peso 600 (`text-label`); las mayúsculas quedan solo para LIVE
- Esquinas: ventanas y paneles 14 px (`rounded-xl`), botones, campos y tarjetas 10 px (`rounded-lg`), controles chicos 8 px (`rounded-sm`)
- Superficie: web
- Plantilla: ninguna; las vistas conservan la distribución de la versión anterior
- Módulos de reglas: governance, foundations, accessibility, usability, patterns, layout, content, motion, data-viz, fluidity, performance

### Entrega

- Stack: React + TypeScript + Tailwind, con Recharts en los gráficos, empaquetado con Vite (`frontend/`)
- Componentes del registro: instalados en `frontend/src/components/ui/`, con el aspecto de bot-tv
- Modos: oscuro (único modo)
- Densidad: compacta (supuesto)
- Texto: español de Chile, mayúscula inicial; números y fechas es-CL con reloj de 24 horas (`APP_LOCALE` en `frontend/src/lib/format.ts`)
- Logo: `frontend/public/icons/`
- Imágenes de referencia: ninguna

## Vistas por dispositivo

Tamaños a sostener: 320 px de ancho, 360x800, 768x1024, 1440x900 y horizontal 812x375. El layout de cada uno está en la sección 1 de [rules.md](rules.md).

## Pantallas

La tarea y el contenido de cada pestaña (Chat, Stream, Comunidad, Analíticas, Agente) están en [docs/features.md](../docs/features.md). Agrega aquí una sección solo para pantallas o flujos nuevos.

### Configuración

Construida el 2026-12-23 en `frontend/src/features/settings/`.

- Tarea: conectar con Twitch la cuenta del streamer, o también la de un bot, y saber si la app está escuchando el canal
- Cómo se llega: botón de engranaje en la cabecera, en todas las vistas, y dirección propia (`/configuracion`). Las cinco pestañas no cambian. Un punto ámbar avisa cuando el bot está detenido o con error
- Plantilla: `settings` del plugin, con el aspecto de bot-tv; el orden de la primera vez viene de `onboarding`
- Secciones, en este orden:
  1. **Cuentas de Twitch:** una fila por cuenta (Streamer y después Bot) con avatar, nombre y estado. El nombre lo entrega Twitch al conectar; nadie lo escribe. Estados: Conectada, Sin conectar, Faltan permisos o Sesión vencida
  2. **Aviso**, solo si la app no está escuchando el canal: el motivo y "Reintentar". Con todo en orden basta con "Conectada"
- **Ayuda**, en la barra de la vista: ventana con los tres pasos para conectar, la dirección de retorno que se registra en la consola de Twitch y qué hacer si Twitch la rechaza. Si el servidor no tiene las credenciales de la aplicación, lo dice sobre las cuentas. El secreto y los tokens nunca se muestran
- Acciones: conectar una cuenta, volver a conectarla (solo si faltan permisos o venció la sesión), desconectarla (pide confirmación), iniciar, reintentar, abrir la ayuda, copiar la dirección de retorno
- Primera vez: sin cuentas conectadas, la app abre aquí. Las demás pestañas explican qué falta y llevan a Configuración
- Al volver de Twitch: la fila muestra el resultado. Si se canceló, venció o falló, dice qué pasó y ofrece intentarlo de nuevo
- Totales: ninguno

### Entrada

Diseño elegido el 2026-12-23. Construida en `frontend/src/features/auth/`.

- Tarea: entrar a la app con la cuenta propia
- Plantilla: `auth` del plugin, con el aspecto de bot-tv. Se aparta de su diseño base: dos zonas en vez de una tarjeta al centro
- Distribución: a la izquierda, la marca, los nombres de las cinco vistas, "Ayuda" y "Privacidad"; a la derecha, el formulario, sin caja. En el teléfono la izquierda queda como una barra con la marca; con el teléfono acostado, como una columna angosta
- Entrar, en este orden: "Entrar con Twitch" (principal), "Usar llave de acceso" y "Entrar con contraseña", que muestra los campos "Correo o usuario de Twitch" y "Contraseña" en la misma pantalla
- La contraseña es la de bot-tv y la pantalla lo dice: "La de bot-tv, no la de Twitch."
- Otras pantallas: crear cuenta (con invitación), confirmar correo, vincular canal, recuperar contraseña, correo enviado y contraseña nueva
- Desde un equipo nuevo, si la cuenta lo pide: el código que llegó al correo
- Desde un correo: confirmar la dirección y "No fui yo", que cierra la sesión de un equipo. Las dos piden un clic
- Avisos: datos incorrectos, junto al formulario y sin decir cuál falló; demasiados intentos, con la hora desde la que se puede volver a probar; sesión vencida, con la vista a la que se vuelve
- Acciones: entrar con Twitch, con llave o con contraseña, mostrar la contraseña, recuperarla, crear la cuenta, enviar otro correo, vincular Twitch, agregar una llave, dejarlo para más tarde, abrir la ayuda y la privacidad
- Totales: ninguno

### Instalación

Aprobada el 2026-12-23. Construida en `frontend/src/features/install/`. Solo se ve en un servidor sin instalar.

- Tarea: dejar la app lista para usarse, con la cuenta de quien la administra
- Plantilla: `onboarding` del plugin en su orden, con la distribución de Entrada: los pasos a la izquierda, con su estado, y el paso actual a la derecha. En el teléfono queda "Paso 2 de 7"
- Pasos: código del servidor (solo en producción), base de datos, tu cuenta, clave maestra, aplicación de Twitch, correo y tu canal. El correo se puede dejar para más tarde
- Si la base ya se usaba en otro equipo, después de su dirección se pide la clave maestra de la copia. Si el canal o la aplicación de Twitch venían de la versión anterior, su paso solo los muestra
- La clave maestra no deja seguir hasta descargar la copia y marcar que se guardó en otro lugar
- Acciones: continuar, descargar la clave, copiar la dirección de retorno, enviar un correo de prueba, vincular Twitch, agregar una llave, usar solo una cuenta Bot
- Totales: el paso actual sobre el total

### Configuración por secciones

Aprobada el 2026-12-23. Construida en `frontend/src/features/settings/`.

- Tarea: cambiar lo propio de la cuenta y revisar quién ha entrado con ella
- Plantilla: `settings` del plugin. Las secciones van a la izquierda, y en el teléfono arriba, en dos filas. Se ve una a la vez
- Cómo se llega: menú de la cuenta, que reemplaza al engranaje de la cabecera: Configuración, Administración (solo quien administra) y Cerrar sesión. El punto ámbar pasa a ese menú
- Secciones:
  1. **Cuenta:** correo y contraseña
  2. **Seguridad:** llaves de acceso, dispositivos con su dirección y cómo entraron, y dos refuerzos opcionales
  3. **Twitch:** lo que hoy es toda la vista, con su Ayuda
  4. **Agente:** clave de Gemini, que nunca se vuelve a mostrar, modelo y condiciones de Google
  5. **Preferencias:** tamaño del texto con una muestra, ocultar bots, y qué se guarda de otros canales y por cuánto tiempo
  6. **Tus datos:** aviso de privacidad, exportar y borrar la cuenta
- **Confirma que eres tú:** ventana antes de un cambio delicado, con llave, Twitch o contraseña. Dura 10 minutos
- Los interruptores y selectores se aplican al tocarlos; lo demás se cambia con su botón
- Acciones: cambiar el correo y la contraseña, agregar y quitar llaves, cerrar un dispositivo o todos los demás, activar los refuerzos, conectar y desconectar Twitch, reemplazar y quitar la clave de Gemini, elegir el modelo, exportar, borrar la cuenta
- Totales: ninguno

### Administración

Aprobada el 2026-12-23. Construida en `frontend/src/features/admin/`. Solo la ve quien administra la app.

- Tarea: saber qué hizo una cuenta y cortarle el acceso
- Plantilla: `audit-log` del plugin para Actividad; el resto, tablas y líneas de ajustes como en Configuración
- Secciones, con la misma distribución de Configuración:
  1. **Actividad:** si la auditoría está íntegra, filtros por texto, cuenta, grupo y resultado, y una tabla con fecha, cuenta, acción, resultado y desde dónde. Cada fila abre su detalle, con el valor anterior y el nuevo. Nada se edita ni se borra
  2. **Cuentas:** correo, canal, estado, último acceso y acciones de hoy. La ficha suma dispositivos, errores y consultas al agente
  3. **Registros:** los técnicos del servidor, en vivo, por nivel y con búsqueda
  4. **Alertas:** las que faltan por revisar, y cuándo avisar
  5. **Servidor:** aplicación de Twitch, correo, dirección pública, uso de la base, cuánto se guarda, contacto para datos personales, clave maestra y apagar
- Acciones: filtrar, abrir un detalle, comprobar la auditoría, exportar, invitar, cerrar sesiones, suspender y reactivar, pausar los registros, marcar una alerta como revisada, cambiar los servicios, probar el correo, descargar la clave maestra, apagar el servidor
- Totales: el pie de Actividad es la suma de lo que muestran los filtros; "3 cuentas, 2 conectadas" sale de la misma tabla

### Chat de otro canal

Aprobada el 2026-12-23. Construida en `frontend/src/features/chat/` (`other-channel-view.tsx`), en `/chat/otro`.

- Tarea: leer y escribir en el chat de otro canal, y moderar donde se es moderador
- Cómo se llega: en Chat, dos opciones: **Mi canal** y **Otro canal**. Con un canal abierto, la segunda lleva su nombre, y al salir vuelve a "Otro canal". Con la cuenta Bot sola, Chat abre directamente en la búsqueda y las demás vistas quedan apagadas
- Búsqueda: el nombre del canal; debajo, "Favoritos", "Donde moderas" y "Últimos visitados", con si está en vivo y el rol
- Canal abierto: nombre, si está en vivo y el rol a la derecha, antes de escribir nada. El campo dice en qué canal se escribe y con qué cuenta
- Borrar, purgar y banear aparecen en el menú del mensaje solo si se es moderador
- El chat propio sigue recibiendo mensajes mientras se mira otro
- Acciones: buscar, abrir, escribir, ver un perfil, borrar un mensaje, purgar, banear, salir del canal, volver a "Mi canal"
- Totales: ninguno

### Comunidad y Analíticas de otro canal

Pedidas el 2026-12-24. Construidas en `frontend/src/features/community/` y `features/analytics/`, en `/comunidad/otro` y `/analiticas/otro`.

- Tarea: ver quién forma la comunidad de un canal donde se modera, y cómo va su directo
- Cómo se llega: la misma franja del chat, **Mi canal** y **Otro canal**. El otro es uno solo en toda la app: abrirlo, cambiarlo o salir de él vale para Chat, Comunidad, Analíticas y Agente
- Sin un canal abierto donde se modere: la lista "Donde moderas", y nada más. Elegir uno lo abre
- Comunidad: seguidores, cuántos escribieron y sus mensajes; la misma tabla, filtros y páginas de la propia. Al tocar a alguien: desde cuándo sigue, su rol, lo que escribió, purgar y banear
- Analíticas: cuatro cifras, cuánto del directo se alcanzó a ver, espectadores, actividad del chat, los 10 que más escriben y los nuevos seguidores
- Lo que no se sabe se dice y nunca se muestra como cero: un hueco en la curva, un tramo rayado, "No sigue el canal" en vez de "Nunca ha seguido"
- Ausente, porque Twitch no se lo da a un moderador: quién dejó de seguir, nivel de suscripción, eventos del directo y cambiar roles
- Totales: los mensajes de la actividad del chat suman el volumen de chat

## Criterios de aceptación

- CA-1: Chat, Stream, Analíticas, Comunidad y Agente conservan la distribución, los colores, la letra, los tamaños y los textos de la versión anterior a 360x800, 768x1024, 1440x900 y 812x375; solo cambian los iconos
- CA-2: En Chat, los mensajes, raids, suscripciones, avisos y mensajes borrados aparecen sin mover la lectura cuando el chat está desplazado hacia arriba
- CA-3: En Chat, se puede responder, borrar un mensaje y abrir el perfil de un usuario sin salir de la vista
- CA-4: A 320 px de ancho ninguna vista corta texto ni se desplaza hacia los lados
- CA-5: Paneles, menús y ventanas se cierran con Escape y con el botón atrás, y el foco vuelve a donde estaba
- CA-6: En Configuración sin cuentas conectadas, Streamer y Bot aparecen "Sin conectar", con el mismo botón "Conectar"
- CA-7: En Configuración, una cuenta conectada muestra su nombre y "Conectada"; un intento cancelado o fallido dice qué pasó y permite repetirlo
- CA-8: Configuración nunca muestra un token ni el secreto, y desconectar pide confirmación con el nombre de la cuenta

## Supuestos

- Los puntos marcados con "(supuesto)".

## Conflictos

- Ninguno abierto.

## Cambios

La entrada más reciente va primero (`GOV-005`).

### 2026-12-25 · Instalación sin código en la red local

Pedido por: leo-kleis.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| El paso "Código del servidor" sale solo en producción, o si se define `INSTALL_CODE`; en la red local son seis pasos | `PAT-029` | Lo pidió el usuario: su red es de confianza |

### 2026-12-24 · Otro canal en Comunidad, Analíticas y Agente

Pedido por: leo-kleis.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| Comunidad y Analíticas tienen la franja "Mi canal / Otro canal" del chat, con dirección propia | `PAT-029`, `FND-025` | Pedido |
| En ellas solo se elige entre los canales donde se modera (`other-channel.tsx`) | `PAT-001` | Pedido; Twitch no da esos datos a nadie más |
| Los minutos sin datos cortan la curva de espectadores, y los intervalos sin escuchar salen rayados, con su texto en el detalle y para lectores de pantalla | `DVZ-019`, `FND-006` | Un cero diría que no había nadie |
| "Actualizar" pasa a la franja, y el directo se elige en una sola línea, también en las Analíticas propias | `LAY-001` | Con la franja, en el teléfono quedaba poco espacio para los gráficos |
| Los decimales del ritmo del chat llevan coma | `CNT-013` | Iban con punto |
| El círculo del agente abre la lista de canales: el propio, el que está abierto y "Abrir ..." los demás donde se modera. El campo dice sobre cuál se pregunta, y la respuesta, cuál consultó | `PAT-001`, `CNT-026` | Pedido |
| El panel de una persona de otro canal muestra su rol, su apodo y desde cuándo sigue | `FND-025` | Solo tenía sus mensajes |
| La cuenta del streamer se llama "Streamer" también al elegir con cuál se escribe | `CNT-026` | Decía "Broadcaster" |
| El foco se ve en la lista de los chats, y las franjas se tocan en 44 px también con el teléfono acostado | `A11Y-032` | Lo encontró la revisión |

### 2026-12-24 · Un solo chat para los dos canales y el agente

Pedido por: leo-kleis.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| El agente usa la misma barra, la misma lista y la misma fila de mensaje que los dos chats: foto, nombre, hora y texto, sin globos. La pregunta lleva tu foto y tu nombre; la respuesta, un icono, "Agente" y el modelo. Se aparta de CA-1 | `FND-025` | Pedido: todos los chats y su barra deben ser lo mismo |
| Las piezas pasan a `components/`: `composer`, `composer-slot`, `message-list` y `message-frame`. Cada chat configura lo suyo: el círculo, el límite, las líneas y qué fila dibuja | `FND-025` | Había dos envoltorios casi iguales, y el agente no compartía nada |
| El modelo y su consumo pasan a la franja de arriba del agente, en vez del título. En el teléfono, el consumo se ve solo si hay que esperar | `LAY-001`, `A11Y-017` | La barra quedó igual a la de los chats |
| El agente ya no salta al final mientras se lee más arriba: ofrece "Mensajes nuevos". Al preguntar, sí | `FLU-001` | Se comporta como el chat |
| Las flechas recorren también la conversación del agente. Un mensaje más alto que la pantalla se desplaza hasta su borde antes de pasar al siguiente | `A11Y-002` | Una respuesta larga no se podía leer así con el teclado |
| "Otro canal" toma el nombre del canal abierto, en los dos chats, y vuelve a "Otro canal" al salir (`view-bar`) | `PAT-001`, `CNT-026` | Pedido |
| Al salir de un canal, el foco pasa a "Otro canal" | `A11Y-032` | Se perdía con el botón |
| Un fallo al enviar dice "No se pudo enviar" también en otro canal | `CNT-008` | Cada chat lo decía distinto |
| Los botones de las franjas, las dos opciones y el modelo se tocan en 44 px en el teléfono, sin verse más grandes (`touch-area`) | `FND-025` | Se veían y se tocaban en 24 px |

### 2026-12-24 · Chat de otro canal

Pedido por: leo-kleis.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| "Favoritos" con una estrella en cada canal, y "Limpiar lista" en Últimos visitados, que no borra los mensajes guardados. Las listas usan el ancho de la pantalla, con varios canales por línea | `PAT-029`, `LAY-020` | Pedido; la columna angosta desperdiciaba espacio |
| "En canal" también en otro canal, solo donde se modera: Twitch no la entrega a nadie más. Comparte la fila y el marco con la del canal propio (`people-panel.tsx`) | `FND-025` | Pedido |
| Fotos de las personas y los canales, que se piden a Twitch al momento y no se guardan | `FND-025` | Solo se veía la inicial |
| La barra para escribir muestra la foto de la cuenta que escribe, como en el canal propio pero sin selector, y el texto queda en "En {canal}" | `FND-025`, `CNT-026` | Las dos barras se veían distintas |
| Se construye, con dirección propia y las mismas piezas del chat (`message-feed`, `message-row`, `menu-shell`) | `FND-025`, `PAT-029` | Maqueta aprobada |
| La franja de arriba dice en cuál de los dos chats se está. En el teléfono, sus botones quedan en iconos | `LAY-001`, `A11Y-017` | No caben con su nombre a 360 px |
| Purgar y banear piden confirmar, también desde el menú del mensaje | `PAT-034` | Igual que en el perfil del canal propio |
| "Ver mensajes de..." abre lo que esa persona escribió ahí. No es un perfil: no tiene apodo ni roles | `CNT-026` | Lo de cada canal queda aparte |
| Preferencias suma qué se guarda de otros canales, por cuánto tiempo, y las personas olvidadas | `PAT-029` | Maqueta aprobada |
| Con la cuenta Bot sola, las demás vistas salen apagadas y dicen qué falta | `PAT-001` | Maqueta aprobada |

### 2026-12-24 · Administración

Pedido por: leo-kleis.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| Se construyen Actividad, Cuentas, Registros, Alertas y Servidor | `LAY-020`, `PAT-029`, `CNT-026` | Maqueta aprobada |
| En el teléfono, las tablas dejan solo las columnas que se necesitan para elegir una fila; el resto está en su detalle | `A11Y-017`, `LAY-001` | Seis columnas no caben |
| El detalle dice cada dato con su nombre, no con el interno de la app | `CNT-026` | Lo lee una persona |
| Se suma el contacto para datos personales, que sale en el aviso de privacidad | `CNT-026` | La ley pide decir a quién escribirle |
| Correos pasa de Configuración a Servidor | `PAT-029` | Es del servidor y no de una cuenta |
| El menú de secciones dice cuántas alertas faltan por revisar (`section-layout`) | `PAT-001` | Se ven sin entrar a buscarlas |
| Lo elegido en un selector angosto se corta antes de la flecha (`select`) | `FND-025` | A 320 px se montaba sobre ella |

### 2026-12-24 · Configuración: Agente, Preferencias, Tus datos y Correos

Pedido por: leo-kleis.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| Se construyen Agente, Preferencias y Tus datos | `PAT-029`, `LAY-020`, `CNT-026` | Maqueta aprobada |
| Se suma Correos: cambia la cuenta que envía, con una prueba antes de reemplazar a la anterior | `PAT-034` | Todo se configura desde la app, sin comandos |
| Exportar descarga el archivo al momento, en vez de avisar cuando esté listo | `FLU-001` | Prepararlo aparte dejaría una copia de los datos en el servidor |
| Borrar la cuenta pide escribir el correo: el botón espera hasta que calce (`requiredText` de `confirm-dialog`) | `PAT-034`, `FND-025` | No se puede deshacer |
| El aviso de privacidad sigue la lista de la Ley 21.719, artículo 14 ter | `CNT-026` | Antes era un resumen |
| El panel izquierdo de la entrada queda fijo al desplazar | `LAY-001` | Con un texto largo, sus elementos quedaban fuera de la pantalla |

### 2026-12-23 · Entrada

Pedido por: leo-kleis.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| Se define la pantalla de entrada, con dos zonas y Twitch como acción principal | `GOV-004`, `PAT-001`, `PAT-034` | Elegida entre dos diseños |
| Se construye. Se suman el código de un equipo nuevo, "No fui yo" y la página de privacidad, con las mismas piezas | `PAT-034`, `CNT-026` | Las tres formas salen del plan de cuentas aprobado |
| Se construye Instalación, con el paso "Esta base ya se usaba" | `PAT-034`, `GOV-004` | Sin él, instalar en otro equipo perdería lo cifrado |
| Configuración pasa a secciones con dirección propia (`/configuracion/seguridad`), y "Confirma que eres tú" se abre sola cuando un cambio lo necesita | `PAT-029`, `LAY-020` | Maqueta aprobada |
| La cabecera de las ventanas (`dialog`) reserva el lugar del botón de cerrar también en el teléfono | `FND-025` | La "X" tapaba el texto |
| Una pestaña abierta nota que la app cambió de versión y se recarga sola; si hay un texto o una ventana a medias, avisa y espera | `CNT-026` | Lo pidió el usuario: una pestaña antigua siguió abierta con la versión anterior |
| "Agregar llave" se esconde si este equipo ya tiene una de la cuenta, y el texto dice por qué | `CNT-026`, `PAT-001` | Lo pidió el usuario: el botón sobraba |
| El paso "Correo" de la instalación se conecta con Google y ya no pide una contraseña de aplicación: cuatro pasos numerados, las dos claves y el botón | `CNT-026`, `PAT-001` | Lo pidió el usuario: la app solo puede enviar, no leer |
| Lo que el navegador llena solo se ve igual que lo escrito (`input`), y las claves de otros sitios no se llenan con contraseñas guardadas | `FND-001` | Se veía amarillo y ponía una contraseña que no era |
| Los campos dicen su formato y sus límites, el error sale al dejar el campo, la contraseña nueva se escribe dos veces y lleva un signo, el correo es de Gmail, y el botón se activa cuando está todo, diciendo qué falta | `PAT-029`, `CNT-026` | Lo pidió el usuario al probar la instalación |
| Al cambiar de pantalla, cerrar una ventana o desaparecer una línea, el foco va al título o vuelve al botón que la abrió; una ventana con un campo se abre en él | `A11Y-032`, `PAT-029` | Revisión de la fase: quien usa el teclado se perdía |
| "Enviar otro" envía de verdad, y se agrega "Escribir otro correo" | `CNT-026` | Revisión de la fase: solo volvía al formulario |
| Los enlaces dentro de una frase van subrayados | `A11Y-012` | Solo por el color no se distinguían del texto |
| El menú de la cuenta reemplaza al engranaje, y apagar el bot solo lo ve quien administra | `PAT-029` | Maqueta aprobada |
| Piezas nuevas: `checkbox` del registro con el aspecto de bot-tv; `form-fields` y `notice`, propias y compartidas | `FND-018`, `FND-025` | Las usan también Instalación y Configuración |
| Una lista (`select`) ya no le quita el foco a lo que se está escribiendo al terminar de cerrarse | `A11Y-032` | Se podía perder lo escrito justo después de elegir |
| Se definen Instalación, Configuración por secciones, Administración y Chat de otro canal, con el menú de la cuenta en vez del engranaje | `GOV-004`, `LAY-020`, `PAT-029` | Necesarias para las cuentas. Mostradas como maquetas con las piezas de la app, no en la página de definición, porque la app conserva su aspecto (`GOV-005`) |

### 2026-12-23 · Movimiento de paneles y pestañas

Pedido por: leo-kleis.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| El panel lateral entra deslizándose desde la derecha, sólido, y sale por el mismo lado (`ui/sheet.tsx`) | `MOT-009`, `MOT-020` | Usaba el giro de las ventanas centrales: no parecía venir del borde donde queda |
| Al cambiar de vista, la anterior se oscurece en 130 ms y las piezas de la nueva se aclaran una tras otra, 35 ms entre cada una, dentro de medio segundo (`appear-*` y `appear-children` en `index.css`) | Desviación de `MOT-001` y `MOT-005` | Pedido: que se note el cambio y que cada pieza aparezca con intención |
| La pestaña elegida y el engranaje cambian de color en 300 ms | Desviación de `MOT-005` | Pedido: que la pestaña se aclare de a poco |
| Las demás vistas se descargan con la app ya abierta | `FLU-001` | Sin eso, el cambio esperaría a la red la primera vez |
| Al presionar dos pestañas seguidas siempre queda la última. La animación pasa a ser propia (`lib/view-change.ts`) y todo enlace a otra vista usa `ViewLink` | `FLU-001` | Con la del enrutador, a veces la vista anterior quedaba en pantalla |

### 2026-12-23 · Configuración

Pedido por: leo-kleis.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| Vista Configuración, con las cuentas de Twitch, el estado del bot y la dirección de retorno | `GOV-004`, `LAY-020` | Pedido: conectar las cuentas desde la app y no con un script |
| El estado del bot deja de ser una sección: queda un aviso que aparece solo si algo falla | `LAY-020`, `CNT-026` | Pedido: con la cuenta "Conectada" ya se sabe |
| "Aplicación de Twitch" deja de ser una sección y pasa a la ventana de Ayuda | `LAY-020` | Pedido: solo importa la primera vez, o cuando algo falla |
| La cuenta Bot es opcional: con el streamer conectado, su botón deja de destacarse | `PAT-001` | Pedido: la app debe funcionar con una sola cuenta |
| "Volver a conectar" aparece solo cuando faltan permisos o venció la sesión | `PAT-001` | Pedido: con la cuenta en orden no hace falta |
| El streamer va primero, y las dos cuentas tienen el mismo botón mientras les falte algo | Desviación de `PAT-001` | Pedido: destacar solo el del bot lo hacía parecer más importante |
| Engranaje en la cabecera | `PAT-001` | Una sexta pestaña no cabe en el teléfono, y esta vista se usa al empezar o cuando algo falla |
| Las vistas que necesitan el bot dicen por qué no está y llevan a Configuración | `PAT-004`, `CNT-008` | Antes la app no abría sin cuentas |
| "Bot" en el panel de conexiones, y sin "LIVE" ni usuarios cuando el bot está detenido | `CNT-008` | Quedaban datos viejos a la vista |

### 2026-12-23 · Migración a React

Pedido por: leo-kleis. El aspecto se mantiene; estos son los cambios que se notan.

| Qué cambió | Reglas | Por qué |
|---|---|---|
| Iconos de lucide en vez de Font Awesome | `FND-020` | Pedido; son los de las piezas del plugin |
| Cada vista tiene su dirección (`/chat`, `/analiticas`...): recargar se queda en la vista abierta | — | Antes siempre volvía a Chat |
| El botón atrás cierra también los paneles de Analíticas, los menús y los selectores | — | Solo lo hacían algunos paneles |
| Al reconectar no se repiten los avisos de seguidores ya vistos | — | El servidor vuelve a enviar el historial |
| Los botones que no se pueden usar por un motivo (Clip sin directo) reciben el foco y lo explican | `A11Y-019` | Con teclado no se podía saber por qué |
| Enter en una confirmación con texto confirma | — | Había que ir hasta el botón |
| En el chat, los mensajes son una sola parada de Tab: las flechas los recorren y Enter abre su menú | — | Había dos paradas por mensaje, y borrar uno solo se podía con el mouse |
| F6 crea un clip desde cualquier vista | — | Solo funcionaba con el chat abierto |
| Las barras de Analíticas se recorren y abren con el teclado | `A11Y-002` | Solo respondían al mouse |
| Un fallo al borrar un mensaje o limpiar la conversación del agente ahora avisa | — | Antes no pasaba nada |
| En Comunidad, los filtros usan una sola fila desde 1600 px | — | A 1440 px las fechas no cabían |
| Los canjes de puntos de Analíticas usan cinco colores del tema en vez de ocho propios | `FND-001` | Los demás repetían el color de otro evento |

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
