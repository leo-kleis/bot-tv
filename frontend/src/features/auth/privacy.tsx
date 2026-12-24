import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { EntryPage } from '@/components/entry-page';
import { LINK } from '@/lib/link';
import { ENTRY_PATHS } from '@/lib/paths';

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-body font-bold">{title}</h2>
      <div className="mt-1 grid gap-2 text-body-sm text-soft-foreground">{children}</div>
    </section>
  );
}

/** Qué guarda la app de quien la usa. Se acepta al crear la cuenta. */
export function PrivacyPage() {
  return (
    <EntryPage title="Qué se registra">
      <Topic title="Tu cuenta">
        <p>
          Tu correo, tu contraseña de una forma que nadie puede leer, las cuentas de Twitch que
          vincules y los equipos desde los que entras. Se guarda mientras exista la cuenta.
        </p>
      </Topic>
      <Topic title="Lo que haces en la app">
        <p>
          Cada entrada y cada acción (moderar, cambiar el título, usar el agente) queda registrada
          por 12 meses, con la fecha, la dirección y el equipo. Quien administra este servidor puede
          ver ese registro, y nadie puede cambiarlo.
        </p>
        <p>Nunca se registran contraseñas, códigos ni claves.</p>
      </Topic>
      <Topic title="El chat">
        <p>
          Los mensajes de tu canal se guardan para mostrarte lo que ha escrito cada persona. Solo tú
          los ves en la app.
        </p>
        <p>
          Lo que le preguntes al agente, y los mensajes que necesite para responder, van a Google
          Gemini.
        </p>
      </Topic>
      <Topic title="Los correos">
        <p>Salen por Gmail, y solo son avisos de tu cuenta: nunca publicidad.</p>
      </Topic>
      <p className="text-body-sm">
        <Link to={ENTRY_PATHS.signIn} className={LINK}>
          Volver a entrar
        </Link>
      </p>
    </EntryPage>
  );
}
