import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Mail } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { changePassword, type Me, ME_KEY, meQuery, requestEmailChange } from '@/api/me';
import { ActionButton } from '@/components/action-button';
import { EmailField, NewPasswordFields } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { LineButton, Section, SettingLine } from '@/components/section';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorState, LoadingState } from '@/components/view-states';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { isAllowedEmail } from '@/lib/email';
import { focusFirstField } from '@/lib/focus';
import { formatDate } from '@/lib/format';
import { notify } from '@/live';

interface FormProps {
  onDone: () => void;
}

function EmailForm({ onDone }: FormProps) {
  const [email, setEmail] = useState('');
  const change = useMutation({
    mutationFn: requestEmailChange,
    onSuccess: () => {
      notify.success(`Te enviamos un enlace a ${email}. Ábrelo para terminar el cambio.`);
      onDone();
    },
  });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!change.isPending) change.mutate(email);
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {change.error && <Notice tone="error">{change.error.message}</Notice>}
      <EmailField
        label="Correo nuevo"
        autoComplete="email"
        value={email}
        onChange={event => setEmail(event.target.value)}
      />
      <ActionButton
        type="submit"
        isPending={change.isPending}
        pendingLabel="Enviando..."
        blocked={!isAllowedEmail(email)}
      >
        Enviar enlace
      </ActionButton>
    </form>
  );
}

function PasswordForm({ onDone }: FormProps) {
  const queryClient = useQueryClient();
  const email = useQuery(meQuery()).data?.email;
  const [password, setPassword] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      notify.success('Contraseña cambiada. Cerramos las demás sesiones.');
      void queryClient.invalidateQueries({ queryKey: ME_KEY });
      onDone();
    },
  });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (password && !change.isPending) change.mutate(password);
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {change.error && <Notice tone="error">{change.error.message}</Notice>}
      {/* Para que el administrador de contraseñas sepa de qué cuenta es. */}
      <input hidden readOnly autoComplete="username" value={email ?? ''} />
      <NewPasswordFields label="Contraseña nueva" onChange={setPassword} />
      <ActionButton
        type="submit"
        isPending={change.isPending}
        pendingLabel="Guardando..."
        blocked={!password}
      >
        Guardar
      </ActionButton>
    </form>
  );
}

const FORMS = {
  email: {
    title: 'Cambiar el correo',
    text: 'Sigue el de siempre hasta que abras el enlace que enviaremos al nuevo.',
    Form: EmailForm,
  },
  password: {
    title: 'Cambiar la contraseña',
    text: 'Se cierran tus sesiones en los demás dispositivos.',
    Form: PasswordForm,
  },
} as const;

function describeEmail(me: Me): string {
  return me.is_email_verified ? me.email : `${me.email} · Sin confirmar`;
}

/** Correo y contraseña. */
export function AccountSection() {
  const { data: me, error, refetch } = useQuery(meQuery());
  const [opened, setOpened] = useState<keyof typeof FORMS | null>(null);
  // Lo último que se abrió sigue a la vista mientras la ventana se cierra.
  const [shown, setShown] = useState<keyof typeof FORMS>('email');
  const close = () => setOpened(null);
  useBackToClose(opened !== null, close);

  function open(form: keyof typeof FORMS): void {
    setShown(form);
    setOpened(form);
  }

  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!me) return <LoadingState>Cargando tu cuenta...</LoadingState>;

  const { title, text, Form } = FORMS[shown];
  return (
    <Section title="Cuenta">
      <div>
        <SettingLine icon={<Mail />} title="Correo" value={describeEmail(me)}>
          <LineButton
            variant="secondary"
            aria-label="Cambiar el correo"
            onClick={() => open('email')}
          >
            Cambiar
          </LineButton>
        </SettingLine>
        <SettingLine
          icon={<Lock />}
          title="Contraseña"
          value={
            me.password_changed_at ? `Cambiada el ${formatDate(me.password_changed_at)}` : undefined
          }
        >
          <LineButton
            variant="secondary"
            aria-label="Cambiar la contraseña"
            onClick={() => open('password')}
          >
            Cambiar
          </LineButton>
        </SettingLine>
      </div>
      <Dialog open={opened !== null} onOpenChange={isOpen => !isOpen && close()}>
        <DialogContent onOpenAutoFocus={focusFirstField}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{text}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-5 phone:p-3.5 short:p-3.5">
            <Form onDone={close} />
          </div>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
