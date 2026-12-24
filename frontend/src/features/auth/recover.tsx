import { useMutation, useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { requestRecovery, resetPassword, sessionQuery } from '@/api/session';
import { ActionButton } from '@/components/action-button';
import { EntryPage } from '@/components/entry-page';
import { Field, NewPasswordField } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { Button } from '@/components/ui/button';
import { LINK } from '@/lib/link';
import { isLongEnough } from '@/lib/password';
import { ENTRY_PATHS } from '@/lib/paths';

import { useLinkKey } from './entry-params';

function BackToSignIn() {
  return (
    <p className="text-center text-body-sm">
      <Link to={ENTRY_PATHS.signIn} className={LINK}>
        Volver a entrar
      </Link>
    </p>
  );
}

function SentPage({ identifier, onChange }: { identifier: string; onChange: () => void }) {
  const again = useMutation({ mutationFn: requestRecovery });
  let notice: ReactNode = null;
  if (again.error) notice = <Notice tone="error">{again.error.message}</Notice>;
  else if (again.isSuccess) {
    // Sin decir si salió: eso diría si la cuenta existe.
    notice = <Notice tone="success">Pedido otra vez. Revisa también la carpeta de spam.</Notice>;
  }
  return (
    <EntryPage
      title="Revisa tu correo"
      text={
        <>
          Si <strong className="wrap-anywhere text-foreground">{identifier}</strong> tiene una
          cuenta, el enlace ya va en camino. Sirve una vez y vence en 30 minutos.
        </>
      }
      notice={notice}
    >
      <div className="grid gap-2.5">
        <ActionButton
          variant="secondary"
          isPending={again.isPending}
          pendingLabel="Enviando..."
          onClick={() => again.mutate(identifier)}
        >
          Enviar otro
        </ActionButton>
        <Button variant="ghost" className="min-h-11 w-full" onClick={onChange}>
          Escribir otro correo
        </Button>
      </div>
      <BackToSignIn />
    </EntryPage>
  );
}

function RequestPage() {
  const [identifier, setIdentifier] = useState('');
  const request = useMutation({ mutationFn: requestRecovery });
  const hasMail = useQuery(sessionQuery()).data?.can_recover ?? true;

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!request.isPending) request.mutate(identifier);
  }

  if (request.isSuccess) {
    return <SentPage identifier={identifier} onChange={() => request.reset()} />;
  }
  if (!hasMail) {
    return (
      <EntryPage
        title="Recuperar contraseña"
        text="Este servidor todavía no puede enviar correos. Pide ayuda a quien lo administra."
      >
        <BackToSignIn />
      </EntryPage>
    );
  }
  return (
    <EntryPage
      title="Recuperar contraseña"
      text="Te enviamos un enlace para crear una nueva."
      notice={request.error && <Notice tone="error">{request.error.message}</Notice>}
    >
      <form className="grid gap-4" onSubmit={submit}>
        <Field
          label="Correo o usuario de Twitch"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={identifier}
          onChange={event => setIdentifier(event.target.value)}
        />
        <ActionButton type="submit" isPending={request.isPending} pendingLabel="Enviando...">
          Enviar enlace
        </ActionButton>
      </form>
      <BackToSignIn />
    </EntryPage>
  );
}

function NewPasswordPage({ linkKey }: { linkKey: string }) {
  const [password, setPassword] = useState('');
  const [isTooShort, setIsTooShort] = useState(false);
  const reset = useMutation({ mutationFn: resetPassword });

  function submit(event: FormEvent): void {
    event.preventDefault();
    const isShort = !isLongEnough(password);
    setIsTooShort(isShort);
    if (!isShort && !reset.isPending) reset.mutate({ key: linkKey, password });
  }

  if (reset.isSuccess) {
    return (
      <EntryPage
        title="Contraseña guardada"
        text="Se cerraron todas tus sesiones. Al entrar, vuelve a vincular Twitch y a agregar tus llaves de acceso."
      >
        <Link to={ENTRY_PATHS.signIn} className={`${LINK} text-center text-body`}>
          Entrar
        </Link>
      </EntryPage>
    );
  }
  return (
    <EntryPage
      title="Contraseña nueva"
      text="Pasa a ser la única forma de entrar: se cierran tus sesiones, se quitan las llaves de acceso y se desvincula Twitch."
      notice={reset.error && <Notice tone="error">{reset.error.message}</Notice>}
    >
      <form className="grid gap-4" onSubmit={submit}>
        <NewPasswordField
          label="Contraseña nueva"
          value={password}
          error={isTooShort && !isLongEnough(password) ? 'Le faltan caracteres.' : null}
          onChange={event => setPassword(event.target.value)}
        />
        <ActionButton type="submit" isPending={reset.isPending} pendingLabel="Guardando...">
          Guardar
        </ActionButton>
      </form>
      <BackToSignIn />
    </EntryPage>
  );
}

/** Recuperar la contraseña. Con la clave de un enlace del correo, crear la nueva. */
export function RecoverPage() {
  const linkKey = useLinkKey();
  return linkKey ? <NewPasswordPage linkKey={linkKey} /> : <RequestPage />;
}
