import { useMutation, useQuery } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Link } from 'react-router';

import { invitationQuery, register } from '@/api/session';
import { ActionButton } from '@/components/action-button';
import { EntryPage } from '@/components/entry-page';
import { EmailField, NewPasswordFields } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { Checkbox } from '@/components/ui/checkbox';
import { LoadingState } from '@/components/view-states';
import { isAllowedEmail } from '@/lib/email';
import { formatShortDateTime } from '@/lib/format';
import { INLINE_LINK } from '@/lib/link';
import { ENTRY_PATHS } from '@/lib/paths';

import { useLinkKey } from './entry-params';

function EmailSent({ email }: { email: string }) {
  return (
    <EntryPage
      title="Confirma tu correo"
      text={
        <>
          Enviamos un enlace a <strong className="wrap-anywhere text-foreground">{email}</strong>.
          Ábrelo en este navegador para terminar. Vence en 24 horas.
        </>
      }
    >
      <p className="text-body-sm text-muted-foreground">
        ¿No llega? Revisa la carpeta de spam. Para recibir otro,{' '}
        <Link to={ENTRY_PATHS.signIn} className={INLINE_LINK}>
          entra con tu contraseña
        </Link>
        .
      </p>
    </EntryPage>
  );
}

/** Crear la cuenta con una invitación. */
export function RegisterPage() {
  const linkKey = useLinkKey();
  const privacyId = useId();
  const invitation = useQuery(invitationQuery(linkKey));
  const [typedEmail, setTypedEmail] = useState('');
  const [password, setPassword] = useState<string | null>(null);
  const [acceptsPrivacy, setAcceptsPrivacy] = useState(false);
  const create = useMutation({ mutationFn: register });

  if (invitation.isPending) return <LoadingState>Abriendo la invitación...</LoadingState>;
  if (invitation.isError) {
    return (
      <EntryPage
        title="Crear tu cuenta"
        notice={<Notice tone="error">{invitation.error.message}</Notice>}
      >
        <p className="text-body-sm text-soft-foreground">
          Pide otra invitación a quien administra este servidor. Si ya creaste tu cuenta,{' '}
          <Link to={ENTRY_PATHS.signIn} className={INLINE_LINK}>
            entra con ella
          </Link>
          .
        </p>
      </EntryPage>
    );
  }

  const email = invitation.data.email ?? typedEmail;
  if (create.isSuccess) return <EmailSent email={email} />;

  let missing: string | null = null;
  if (!isAllowedEmail(email)) missing = 'Falta un correo de Gmail.';
  else if (!password) missing = 'Falta la contraseña, escrita igual dos veces.';
  else if (!acceptsPrivacy) missing = 'Falta marcar que leíste qué se registra.';

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (missing !== null || !password || create.isPending) return;
    create.mutate({ key: linkKey, email, password, accepts_privacy: acceptsPrivacy });
  }

  return (
    <EntryPage
      title="Crear tu cuenta"
      text={`Te invitó ${invitation.data.from}. La invitación vence el ${formatShortDateTime(invitation.data.expires_at)}.`}
      notice={create.error && <Notice tone="error">{create.error.message}</Notice>}
    >
      <form className="grid gap-4" onSubmit={submit}>
        <EmailField
          label="Correo"
          autoComplete="username"
          readOnly={invitation.data.email !== null}
          value={email}
          onChange={event => setTypedEmail(event.target.value)}
        />
        <NewPasswordFields label="Contraseña" onChange={setPassword} />
        <div className="flex items-start gap-2.5 text-body-sm text-soft-foreground">
          <Checkbox
            id={privacyId}
            checked={acceptsPrivacy}
            onCheckedChange={checked => setAcceptsPrivacy(checked === true)}
          />
          <label htmlFor={privacyId}>
            Leí{' '}
            <a
              href={ENTRY_PATHS.privacy}
              target="_blank"
              rel="noopener noreferrer"
              className={INLINE_LINK}
            >
              qué se registra y por cuánto tiempo
              <span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
            .
          </label>
        </div>
        <ActionButton
          type="submit"
          isPending={create.isPending}
          pendingLabel="Creando..."
          missing={missing}
        >
          Crear cuenta
        </ActionButton>
      </form>
    </EntryPage>
  );
}
