import { useMutation } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

import { connectMail, type InstallState, testMail } from '@/api/install';
import { ActionButton } from '@/components/action-button';
import { EntryPage } from '@/components/entry-page';
import { Field } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { Button } from '@/components/ui/button';
import { useOutsideTrip } from '@/hooks/use-outside-trip';
import { INLINE_LINK } from '@/lib/link';

import { OutsideLink, ReturnAddress } from './step-pieces';
import { hasSpaces, MAX_KEY_LENGTH, NO_SPACES, type StepProps, useFinishStep } from './steps';

const PERSONAL_PROJECT_URL = 'https://console.cloud.google.com/auth/overview/personal';
const GMAIL_API_URL = 'https://console.cloud.google.com/apis/enableflow;apiid=gmail.googleapis.com';
const CLIENT_ID_END = '.apps.googleusercontent.com';

const RESULT_PARAM = 'resultado';
const CONNECTED = 'connected';
const WRONG_APP = 'wrong_app';
/** Cómo se vuelve de Google sin el permiso: los códigos los pone el servidor en la dirección. */
const FAILURES: Record<string, string> = {
  cancelled: 'Cancelaste el permiso en Google. No cambió nada.',
  expired: 'El intento venció. Conecta la cuenta otra vez.',
  invalid: 'La respuesta de Google no era de este intento. Conecta la cuenta otra vez.',
  missing_scopes: 'Faltó aceptar el permiso para enviar correos. Conecta la cuenta y márcalo.',
  [WRONG_APP]: 'Google no reconoce esas claves. Cópialas de nuevo de tu proyecto.',
  failed: 'Google no completó la conexión. Inténtalo de nuevo en unos minutos.',
};

/** Cómo se volvió de Google, si se viene de ahí. */
function useGoogleResult(): string | null {
  const [params, setParams] = useSearchParams();
  // Se lee una vez y se quita de la dirección: recargar no debe repetirlo.
  const [result] = useState(() => params.get(RESULT_PARAM));
  useEffect(() => {
    if (params.has(RESULT_PARAM)) setParams({}, { replace: true });
  }, [params, setParams]);
  return result;
}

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

interface ConnectFormProps {
  state: InstallState;
  /** Escribir otras claves, aunque ya haya unas guardadas. */
  isReplacing: boolean;
  onReplace: () => void;
  trip: ReturnType<typeof useOutsideTrip<Parameters<typeof connectMail>[0]>>;
}

function ConnectForm({ state, isReplacing, onReplace, trip }: ConnectFormProps) {
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [isIdLeft, setIsIdLeft] = useState(false);
  const isKnown = Boolean(state.google_client_id) && !isReplacing;
  const isComplete =
    isKnown ||
    (describeClientId(clientId) === null && clientSecret !== '' && !hasSpaces(clientSecret));

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (trip.isLeaving || !isComplete) return;
    trip.go(isKnown ? undefined : { client_id: clientId, client_secret: clientSecret });
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {isKnown ? (
        <p className="text-body-sm text-soft-foreground">
          Id. de cliente: <code className="wrap-anywhere">{state.google_client_id}</code>.{' '}
          <button type="button" className={INLINE_LINK} onClick={onReplace}>
            Usar otras claves
          </button>
        </p>
      ) : (
        <>
          <ProjectSteps address={state.google_redirect_uri ?? ''} />
          <Field
            label="Id. de cliente"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={MAX_KEY_LENGTH}
            required
            value={clientId}
            error={isIdLeft && clientId ? describeClientId(clientId) : null}
            onBlur={() => setIsIdLeft(true)}
            onChange={event => setClientId(event.target.value.trim())}
          />
          <Field
            label="Secreto de cliente"
            type="password"
            // "off" no basta: el navegador pondría aquí la contraseña de la app.
            autoComplete="new-password"
            maxLength={MAX_KEY_LENGTH}
            required
            value={clientSecret}
            error={hasSpaces(clientSecret) ? NO_SPACES : null}
            onChange={event => setClientSecret(event.target.value.trim())}
          />
        </>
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

/** Desde dónde salen los correos. La prueba confirma, de paso, el de quien administra. */
export function MailStep({ state, onDone }: StepProps & { state: InstallState }) {
  const result = useGoogleResult();
  const [isReplacing, setIsReplacing] = useState(result === WRONG_APP);
  const trip = useOutsideTrip(connectMail);
  const test = useMutation({ mutationFn: testMail });
  const finish = useFinishStep('mail', onDone);
  const address = isReplacing ? null : state.mail_address;
  const error = trip.error ?? test.error ?? finish.error;

  let notice: ReactNode = null;
  if (error) notice = <Notice tone="error">{error.message}</Notice>;
  else if (test.isSuccess) {
    notice = (
      <Notice tone="success">
        Enviamos una prueba a {state.email}. Su enlace confirma tu correo: puedes abrirlo ahora o
        más tarde.
      </Notice>
    );
  } else if (result && result !== CONNECTED) {
    // Lo que venga en la dirección lo puede escribir cualquiera.
    const failure = FAILURES[Object.hasOwn(FAILURES, result) ? result : 'failed'];
    notice = <Notice tone="error">{failure}</Notice>;
  }

  return (
    <EntryPage
      title="Correo"
      text="Desde aquí salen las invitaciones, los avisos y la recuperación de contraseñas. Google solo dejará enviar: la app no puede leer tus correos."
      notice={notice}
    >
      {address ? (
        <>
          <p className="flex flex-wrap items-center gap-x-1.5 text-body-sm">
            <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-success" />
            <span className="font-semibold text-success">Conectada</span>
            <span className="wrap-anywhere">{address}</span>
            <button type="button" className={INLINE_LINK} onClick={() => setIsReplacing(true)}>
              Usar otra
            </button>
          </p>
          <ActionButton
            variant={test.isSuccess ? 'secondary' : 'default'}
            isPending={test.isPending}
            pendingLabel="Enviando..."
            onClick={() => test.mutate()}
          >
            {test.isSuccess ? 'Enviar otra prueba' : 'Enviar una prueba'}
          </ActionButton>
        </>
      ) : (
        <ConnectForm
          state={state}
          isReplacing={isReplacing}
          onReplace={() => setIsReplacing(true)}
          trip={trip}
        />
      )}
      {address && test.isSuccess ? (
        <ActionButton
          isPending={finish.isPending}
          pendingLabel="Continuando..."
          onClick={() => finish.mutate()}
        >
          Continuar
        </ActionButton>
      ) : (
        <Button
          variant="ghost"
          className="min-h-11 w-full"
          blocked={finish.isPending}
          onClick={() => finish.mutate()}
        >
          Más tarde
        </Button>
      )}
    </EntryPage>
  );
}
