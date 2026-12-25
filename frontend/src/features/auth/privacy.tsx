import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { privacyQuery, sessionQuery } from '@/api/session';
import { EntryPage } from '@/components/entry-page';
import { formatDays } from '@/lib/format';
import { LINK } from '@/lib/link';
import { ENTRY_PATHS } from '@/lib/paths';
import { PRIVACY_DATE } from '@/lib/privacy';

const DEFAULT_AUDIT_DAYS = 365;
const DEFAULT_LOG_DAYS = 30;

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-body font-bold">{title}</h2>
      <div className="mt-1 grid gap-2 text-body-sm text-soft-foreground [&_strong]:text-foreground">
        {children}
      </div>
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="grid list-disc gap-1.5 pl-4.5 marker:text-muted-foreground">{children}</ul>;
}

/** Qué guarda la app, para qué y por cuánto tiempo. Se acepta al crear la cuenta. */
export function PrivacyPage() {
  const isInside = Boolean(useQuery(sessionQuery()).data?.account);
  const server = useQuery(privacyQuery()).data;
  const auditTime = formatDays(server?.audit_days ?? DEFAULT_AUDIT_DAYS);
  const logTime = formatDays(server?.log_days ?? DEFAULT_LOG_DAYS);
  return (
    <EntryPage
      title="Aviso de privacidad"
      text={
        <>
          Qué se registra y por cuánto tiempo. Vigente desde el{' '}
          <span className="whitespace-nowrap">{PRIVACY_DATE}</span>.
        </>
      }
    >
      <Topic title="Quién responde por tus datos">
        <p>
          La persona que administra este servidor. Quienes hacen bot-tv no reciben nada de lo que se
          guarda aquí.
        </p>
        <p>
          {server?.contact ? (
            <>
              Escríbele a <strong>{server.contact}</strong>.
            </>
          ) : (
            'Si tienes una cuenta, contesta cualquiera de los correos que te envía bot-tv: le llega a ella.'
          )}
        </p>
      </Topic>
      <Topic title="Si tienes una cuenta">
        <List>
          <li>
            <strong>Tu cuenta:</strong> correo, contraseña de una forma que nadie puede leer, llaves
            de acceso, preferencias, dispositivos desde los que entras y las cuentas de Twitch que
            vincules. Sirve para que entres, y solo tú.
          </li>
          <li>
            <strong>Lo que haces en la app:</strong> cada entrada y cada acción, como moderar o usar
            el agente, con la fecha, la dirección y el equipo. Sirve para detectar si alguien más
            usa tu cuenta. Lo ve quien administra, y nadie puede cambiarlo.
          </li>
          <li>
            <strong>Tu canal:</strong> desde que lo vinculas, sus seguidores y directos, y mientras
            está en vivo, el chat y los eventos. Solo tú los ves en la app. Quien administra el
            servidor tiene acceso a la base donde están.
          </li>
          <li>
            <strong>Otros canales:</strong> solo del que tienes abierto y mientras está en vivo, lo
            que se escribe en su chat, quién lo escribe y su rol. Si lo moderas, también cuánta
            gente lo ve. Sus seguidores se leen de Twitch al mirarlos, y no se guardan. Lo que se
            borra en Twitch se borra aquí. Puedes apagarlo en Preferencias.
          </li>
        </List>
        <p>Nunca se registran contraseñas, códigos ni claves.</p>
      </Topic>
      <Topic title="Si escribes en el chat de un canal">
        <p>
          Aunque no tengas cuenta, el canal que usa bot-tv guarda lo que ya es público en Twitch: tu
          usuario, lo que escribes mientras está en vivo, desde cuándo lo sigues y si eres
          moderador, VIP o suscriptor. Quien lleva el canal puede ponerte un apodo. Sirve para
          moderar y para saber quién participa.
        </p>
        <p>
          Quien tiene una cuenta también puede leer aquí el chat de un canal que no es suyo. Lo que
          escribas ahí mientras lo tiene abierto y el canal está en vivo queda en su cuenta, con tu
          rol, y se borra solo. Si es moderador de ese canal, también ve desde cuándo lo sigues.
        </p>
      </Topic>
      <Topic title="Con qué permiso">
        <p>
          Lo de tu cuenta, porque aceptas este aviso al crearla. Lo del chat y el registro de
          seguridad, por el interés de moderar el canal y de proteger las cuentas.
        </p>
      </Topic>
      <Topic title="A quién se le entregan">
        <List>
          <li>
            <strong>Twitch:</strong> lo que haces en tu canal desde la app, como un mensaje o un
            baneo.
          </li>
          <li>
            <strong>Google Gemini:</strong> lo que le preguntas al agente, y los mensajes y personas
            que necesite para responder, de tu canal o del que moderas y tienes abierto, y los
            nombres de los canales donde moderas. Con una clave gratis, Google puede revisar esos
            textos y usarlos para mejorar sus productos.
          </li>
          <li>
            <strong>Gmail:</strong> los correos de tu cuenta, como un código o un aviso. Nunca
            publicidad.
          </li>
          <li>
            <strong>BetterTTV y FrankerFaceZ:</strong> tu navegador les pide los emotes del canal
            que ves.
          </li>
          <li>
            <strong>Have I Been Pwned:</strong> al elegir una contraseña, cinco caracteres de su
            huella, para saber si está filtrada. Con eso no pueden saber cuál es.
          </li>
          <li>
            <strong>La base de datos:</strong> la empresa que la aloja, si quien administra usa una
            en internet.
          </li>
        </List>
        <p>
          Pueden estar en otros países, como Estados Unidos, con reglas distintas a las de Chile. No
          se venden ni se entregan a nadie más.
        </p>
      </Topic>
      <Topic title="Por cuánto tiempo">
        <List>
          <li>Tu cuenta y tu canal: hasta que borres la cuenta.</li>
          <li>Lo de otros canales: 30 días, o los que elijas entre 7 y 90.</li>
          <li>Lo que haces en la app: {auditTime}.</li>
          <li>
            Los registros técnicos del servidor, que pueden nombrar cuentas de Twitch: {logTime}.
          </li>
          <li>Cada sesión: 7 días. El nombre de un equipo: hasta que lo cierres en Seguridad.</li>
        </List>
        <p>
          Desvincular Twitch detiene lo nuevo, y conserva lo guardado por si vuelves a vincularlo.
        </p>
      </Topic>
      <Topic title="Cómo se protege">
        <p>
          Las claves y los permisos se guardan cifrados. Entrar siempre pide una cuenta y una
          conexión segura, y los cambios delicados piden confirmar quién eres.
        </p>
      </Topic>
      <Topic title="Lo que puedes pedir">
        <p>
          Ver, corregir, llevarte, bloquear o borrar tus datos, y oponerte a que se usen. Es gratis.
          Con una cuenta lo haces en Configuración, Tus datos: borrarla quita también tu canal.
        </p>
        <p>
          Si solo escribes en un canal, pídeselo a quien lo lleva: puede borrar tus mensajes y tu
          apodo, y dejar de guardar lo que escribas. Si no sabes quién guarda algo tuyo, pregúntale
          a quien administra este servidor.
        </p>
        <p>
          Al borrar la cuenta, en el registro de seguridad queda lo que hiciste, con un número en
          vez de tu nombre, hasta que venza. Ahí pueden seguir tu usuario de Twitch y parte de tu
          correo. Desde dónde lo hiciste ya no se puede leer. Una copia de seguridad anterior puede
          tardar más en desaparecer.
        </p>
        <p>
          Si te lo niegan o no te responden, desde el 15 de octubre de 2027 puedes reclamar ante la
          Agencia de Protección de Datos Personales de Chile.
        </p>
      </Topic>
      <Topic title="Decisiones automáticas">
        <p>Ninguna. El agente solo actúa cuando se lo pide la persona que lo usa.</p>
      </Topic>
      <Topic title="Edad">
        <p>
          Usar el agente exige tener 18 años, por las condiciones de Google. Un canal puede tener
          espectadores menores de edad: la app no sabe quiénes son, y guarda lo mismo que de los
          demás.
        </p>
      </Topic>
      <p className="text-body-sm">
        {isInside ? (
          <a href="/" className={LINK}>
            Volver a la app
          </a>
        ) : (
          <Link to={ENTRY_PATHS.signIn} className={LINK}>
            Volver a entrar
          </Link>
        )}
      </p>
    </EntryPage>
  );
}
