# Cuentas, seguridad y privacidad

Cómo entra cada persona, qué se registra y qué hacer cuando algo sale mal. Para quien administra un servidor de bot-tv.

---

## 1. Quién puede entrar

- **Nadie entra sin una cuenta.** Sin sesión, el servidor solo entrega la entrada, el aviso de privacidad y lo necesario para instalar la app en el teléfono. La lista está en `src/bot_tv/web/gate.py`.
- **Quien instala el servidor lo administra.** Hay una sola persona con ese papel, y no se puede suspender ni borrar mientras existan otras cuentas.
- **Las demás personas entran con una invitación**, desde Administración, Cuentas. El enlace sirve una vez, vence en 48 horas y solo funciona con el correo que se escribió.
- Se entra con contraseña, con Twitch si la cuenta ya lo vinculó, o con una llave de acceso (huella, rostro o PIN del equipo).
- La sesión dura 7 días. Cerrarla desde Seguridad, o suspender la cuenta desde Administración, corta también lo que tenga abierto.
- Los cambios delicados piden confirmar quién eres, y valen por 10 minutos.
- Cada cuenta ve solo lo suyo: su canal, su historial, su agente y sus claves. Pedir algo de otra responde que no existe, y queda anotado.

Fuera del mismo equipo, la app exige HTTPS.

---

## 2. Dónde está cada secreto

| Qué | Dónde |
|---|---|
| Dirección de la base de datos y clave maestra | En Windows, en `~/.bot-tv/server.json`, cifradas para tu cuenta de Windows. En un hosting, en las variables `DATABASE_URL` y `MASTER_KEY` |
| Tokens de Twitch, clave de Gemini de cada cuenta, aplicación de Twitch y permiso para enviar correos | En la base de datos, cifrados con la clave maestra |
| Contraseñas | En la base, con Argon2id. No se pueden leer, ni comprobar sin la clave maestra |
| Llaves de acceso | Solo la parte pública |
| Sesiones, invitaciones y enlaces | Solo su huella |

Ninguno llega al navegador ni a los registros.

**Guarda una copia de la clave maestra fuera de este equipo.** Se descarga en Administración, Servidor. Sin ella no se puede abrir lo cifrado en otra instalación: habría que conectar de nuevo Twitch, Gmail y Gemini, y crear contraseñas nuevas.

---

## 3. Qué se registra

- **Auditoría** (Administración, Actividad): entradas, cambios de cuenta, moderación, agente y administración, con la fecha, la dirección y el equipo. Dura 12 meses, o lo que elijas en Servidor. La base rechaza cambiarla o borrarla antes, cada fila lleva un sello calculado con la anterior, y una copia en `~/.bot-tv/audit/` permite notar si faltan las más nuevas. "Comprobar" recorre todo, y el servidor lo hace solo una vez al día.
- **Registros técnicos** (Administración, Registros): lo que el servidor escribe en su terminal, con las claves ocultas. Duran 30 días.
- **Alertas**, también por correo: intentos de entrada, dispositivos nuevos, intentos de ver datos de otra cuenta, moderación masiva, cambios delicados, auditoría alterada y correos que no salen.

Esto **detecta** cambios. No los impide a quien controle el servidor y tenga la clave maestra.

---

## 4. Privacidad

- `/privacidad` es público y dice qué se guarda, para qué y por cuánto tiempo. Se acepta al crear la cuenta. Si cambias la app para guardar algo más, cambia también ese texto y su fecha.
- **Antes de invitar a alguien**, escribe en Administración, Servidor, un contacto para datos personales: sale en ese aviso.
- Cada persona exporta y borra sus datos en Configuración, Tus datos.
- Si alguien que escribe en el chat pide no quedar guardado, usa Configuración, Preferencias, **Personas olvidadas**: borra lo que escribió en tu canal y en otros, y deja de guardarlo. Vale para tu cuenta: si te lo piden como quien administra, avisa también a las demás cuentas, porque cada una guarda lo suyo.
- El chat y los eventos se guardan solo mientras el canal está en vivo: los de tu canal, y los del otro que tengas abierto.
- De otro canal, la Comunidad, las Analíticas y el agente muestran solo el que tienes abierto, y solo si Twitch confirma que lo moderas. La cuenta del bot no guarda nada de él.
- Lo de otros canales se borra solo a los 30 días, y antes si se borra en Twitch.
- El agente envía a Google los mensajes y nombres que necesita para responder, de tu canal o de ese otro, y los nombres de los canales donde moderas. Con una clave gratis, Google puede revisarlos.

Twitch y la ley de tu país pueden pedir más que esto. Lee el [acuerdo para desarrolladores de Twitch](https://legal.twitch.com/legal/developer-agreement/) antes de abrir tu servidor a otras personas.

---

## 5. Si perdiste el acceso

1. **Con correo:** "¿Olvidaste tu contraseña?", en la entrada.
2. **Sin correo, siendo quien administra:** crea un archivo vacío llamado `recuperar` en `~/.bot-tv/`, con el servidor encendido. En unos segundos aparece ahí `enlace-de-recuperacion.txt`, que sirve una vez.
3. **Otro equipo, u otra cuenta de Windows:** instala la app de nuevo con la misma base de datos y tu copia de la clave maestra.

---

## 6. Si alguien entró, o se filtró una clave

En este orden:

1. **Corta el acceso.** En Administración, Cuentas, cierra las sesiones de la cuenta o suspéndela. Si no puedes entrar, apaga el servidor.
2. **Cambia lo que pudo verse.** Contraseña y llaves de la cuenta; clave de Gemini; en la [consola de Twitch](https://dev.twitch.tv/console/apps), un secreto nuevo para la aplicación; en [Google Cloud](https://console.cloud.google.com/), un secreto nuevo para el envío de correos; y la contraseña de la base de datos (después, sigue [estos pasos](#si-cambia-la-dirección-de-la-base) para que la app la use).
3. **Si pudo salir la clave maestra o `server.json`**, da por conocido todo lo cifrado: desconecta y vuelve a conectar Twitch en cada cuenta, y cambia todas las claves del punto anterior.
4. **Mira qué hizo.** Actividad, filtrando por la cuenta o por la dirección, y exporta el resultado antes de que venza.
5. **Avisa.** Twitch pide que le escribas de inmediato a `legal@twitch.tv` si alguien entró a un servicio con datos de sus usuarios. Avísales también a las personas con cuenta, y revisa qué exige la ley de tu país.

---

## 7. Respaldo y restauración

Necesitas Docker. Los dos comandos muestran solo lo que hicieron, nunca la dirección ni las claves.

- **Respaldar** todo, sin modificar la base:
  ```bash
  uv run python extra/backup.py save
  ```
  El archivo queda en `backups/completos/`, que no se sube al repositorio. Tiene datos de personas: guárdalo donde nadie más llegue.
- **Restaurar** en una base vacía. Define antes `DATABASE_URL` en esa terminal, con la dirección de la base nueva:
  ```bash
  uv run python extra/backup.py load backups/completos/<archivo>.dump
  ```
  Si la base ya tiene tablas, no la toca. Después, en el mismo equipo, sigue los pasos de abajo. En otro, instala la app con esa dirección y tu copia de la clave maestra.
- **Un respaldo no sirve solo:** sin la clave maestra no se abre lo cifrado.
- Si restauras uno antiguo en la misma dirección, "Comprobar", en Actividad, dirá que faltan registros. Es correcto: la copia de fuera de la base es más nueva. En una dirección distinta esa copia empieza de cero, y no puede decirte qué falta.
- `extra/local_db.py backup` es otra cosa: una copia sin cuentas ni claves, para programar.

### Si cambia la dirección de la base

Pasa al cambiar su contraseña, o al usar otra donde restauraste un respaldo. La app no puede abrir sin ella, así que se cambia desde la terminal:

- **En Windows**, con la app cerrada, define la dirección nueva en esa terminal y guárdala:
  ```powershell
  $env:NEW_DATABASE_URL = "postgresql://..."
  uv run python extra/server_config.py set-database
  ```
  Antes de guardarla comprueba que conecta, y que esa base se abre con la clave maestra de este equipo. Cierra la terminal al terminar: la dirección lleva la contraseña.
- **En un hosting**, cambia `DATABASE_URL` en sus secretos y reinicia.
