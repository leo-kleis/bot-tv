import { type FormEvent, useState } from 'react';

import { ActionButton } from '@/components/action-button';
import { Field } from '@/components/form-fields';
import { OutsideLink, ReturnAddress } from '@/components/outside-pieces';
import type { OutsideTrip } from '@/hooks/use-outside-trip';
import { hasSpaces, MAX_KEY_LENGTH, NO_SPACES } from '@/lib/key-text';
import { INLINE_LINK } from '@/lib/link';
import { cn } from '@/lib/utils';

const PERSONAL_PROJECT_URL = 'https://console.cloud.google.com/auth/overview/personal';
const GMAIL_API_URL = 'https://console.cloud.google.com/apis/enableflow;apiid=gmail.googleapis.com';
const CLIENT_ID_END = '.apps.googleusercontent.com';

/** Qué hacer en Google, una sola vez. */
function ProjectSteps({ address }: { address: string }) {
  return (
    <ol className="grid list-decimal gap-2.5 pl-5 text-body-sm text-soft-foreground marker:text-muted-foreground">
      <li>
        Entra a <OutsideLink href={PERSONAL_PROJECT_URL}>Google Cloud</OutsideLink> con la cuenta
        que enviará los correos, y elige <strong>Aplicación web</strong>.
      </li>
      <li>
        <span className="mb-2 block">
          Agrega esta dirección como URI de redireccionamiento, acepta las condiciones y continúa.
        </span>
        <ReturnAddress address={address} />
      </li>
      <li>Copia aquí las dos claves que aparecen. El secreto se ve una sola vez.</li>
      <li>
        <OutsideLink href={GMAIL_API_URL}>Activa la API de Gmail</OutsideLink> en ese mismo
        proyecto.
      </li>
    </ol>
  );
}

function describeClientId(clientId: string): string | null {
  if (hasSpaces(clientId)) return NO_SPACES;
  return clientId.endsWith(CLIENT_ID_END) ? null : `Termina en ${CLIENT_ID_END}`;
}

export interface GoogleKeys {
  client_id: string;
  client_secret: string;
}

interface ConnectGmailFormProps {
  /** Dirección que hay que registrar en Google. */
  redirectUri: string;
  /** Proyecto con que se irá a Google; null para escribir las claves de otro. */
  clientId: string | null;
  /** Cambiar entre el proyecto guardado y otro. */
  choice?: { label: string; onChange: () => void };
  trip: OutsideTrip<GoogleKeys | undefined>;
}

/** Las claves del proyecto de Google, y la ida a dar el permiso para enviar. */
export function ConnectGmailForm({ redirectUri, clientId, choice, trip }: ConnectGmailFormProps) {
  const [newId, setNewId] = useState('');
  const [secret, setSecret] = useState('');
  const [isIdLeft, setIsIdLeft] = useState(false);
  const isKnown = clientId !== null;
  const isComplete =
    isKnown || (describeClientId(newId) === null && secret !== '' && !hasSpaces(secret));

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (trip.isLeaving || !isComplete) return;
    trip.go(isKnown ? undefined : { client_id: newId, client_secret: secret });
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {isKnown ? (
        <p className="text-body-sm text-soft-foreground">
          Id. de cliente: <code className="wrap-anywhere">{clientId}</code>
        </p>
      ) : (
        <>
          <ProjectSteps address={redirectUri} />
          <Field
            label="Id. de cliente"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={MAX_KEY_LENGTH}
            required
            value={newId}
            error={isIdLeft && newId ? describeClientId(newId) : null}
            onBlur={() => setIsIdLeft(true)}
            onChange={event => setNewId(event.target.value.trim())}
          />
          <Field
            label="Secreto de cliente"
            type="password"
            // "off" no basta: el navegador pondría aquí la contraseña de la app.
            autoComplete="new-password"
            maxLength={MAX_KEY_LENGTH}
            required
            value={secret}
            error={hasSpaces(secret) ? NO_SPACES : null}
            onChange={event => setSecret(event.target.value.trim())}
          />
        </>
      )}
      {choice && (
        <button
          type="button"
          className={cn(INLINE_LINK, 'justify-self-start text-body-sm')}
          onClick={choice.onChange}
        >
          {choice.label}
        </button>
      )}
      <ActionButton
        type="submit"
        isPending={trip.isLeaving}
        pendingLabel="Abriendo Google..."
        blocked={!isComplete}
      >
        Conectar con Google
      </ActionButton>
    </form>
  );
}
