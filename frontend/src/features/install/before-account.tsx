import { useMutation } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useState } from 'react';

import {
  createOwner,
  type InstallState,
  type InstallStep,
  openWithMasterKey,
  saveDatabase,
  sendInstallCode,
} from '@/api/install';
import { ActionButton } from '@/components/action-button';
import { EntryPage } from '@/components/entry-page';
import { Field, NewPasswordField } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { isLongEnough } from '@/lib/password';

interface StepProps {
  onDone: (next: InstallStep) => void;
}

interface OneFieldStepProps extends StepProps {
  title: string;
  text: ReactNode;
  label: string;
  hint?: ReactNode;
  pendingLabel: string;
  /** Lo que se escribe no debe quedar a la vista. */
  isSecret?: boolean;
  placeholder?: string;
  className?: string;
  save: (value: string) => Promise<{ step: InstallStep }>;
}

/** Un paso que pide un solo dato. */
function OneFieldStep({
  title,
  text,
  label,
  hint,
  pendingLabel,
  isSecret = false,
  placeholder,
  className,
  save,
  onDone,
}: OneFieldStepProps) {
  const [value, setValue] = useState('');
  const send = useMutation({ mutationFn: save, onSuccess: ({ step }) => onDone(step) });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!send.isPending) send.mutate(value.trim());
  }

  return (
    <EntryPage title={title} text={text}>
      <form className="grid gap-5" onSubmit={submit}>
        <Field
          label={label}
          hint={hint}
          error={send.error?.message}
          type={isSecret ? 'password' : 'text'}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
          placeholder={placeholder}
          className={className}
          value={value}
          onChange={event => setValue(event.target.value)}
        />
        <ActionButton type="submit" isPending={send.isPending} pendingLabel={pendingLabel}>
          Continuar
        </ActionButton>
      </form>
    </EntryPage>
  );
}

function whereIsCode({ code_file: file, has_code_file: hasFile }: InstallState): ReactNode {
  if (file) {
    return (
      <>
        Escribe el código que el servidor dejó en{' '}
        <code className="wrap-anywhere text-foreground">{file}</code>.
      </>
    );
  }
  if (hasFile) {
    return (
      <>
        En el equipo del servidor, abre la carpeta <code className="text-foreground">.bot-tv</code>{' '}
        de tu usuario y copia el código de <code className="text-foreground">codigo.txt</code>.
      </>
    );
  }
  return (
    <>
      Escribe el código que definiste en <code className="text-foreground">INSTALL_CODE</code>.
    </>
  );
}

export function CodeStep({ state, onDone }: StepProps & { state: InstallState }) {
  return (
    <OneFieldStep
      title="Instalar bot-tv"
      text={<>{whereIsCode(state)} Así solo puede instalar quien tiene acceso a este servidor.</>}
      label="Código"
      placeholder="XXXX-XXXX-XXXX"
      className="font-mono tracking-widest uppercase placeholder:normal-case"
      pendingLabel="Comprobando..."
      save={sendInstallCode}
      onDone={onDone}
    />
  );
}

export function DatabaseStep({ onDone }: StepProps) {
  return (
    <OneFieldStep
      isSecret
      title="Base de datos"
      text="La dirección de tu base en Prisma. Se guarda cifrada en este servidor y no vuelve a mostrarse."
      label="Dirección"
      hint="La encuentras en Prisma Console, en Connect. Empieza con postgres://"
      // Una base nueva tarda un poco: se crean sus tablas.
      pendingLabel="Preparando la base..."
      save={saveDatabase}
      onDone={onDone}
    />
  );
}

export function MasterKeyStep({ onDone }: StepProps) {
  return (
    <OneFieldStep
      isSecret
      title="Esta base ya se usaba"
      text="Para abrir lo que tiene cifrado hace falta su clave maestra. Está en la copia que guardaste al instalar la app por primera vez."
      label="Clave maestra"
      hint="Empieza con btv1-"
      pendingLabel="Comprobando..."
      save={openWithMasterKey}
      onDone={onDone}
    />
  );
}

export function OwnerStep({ onDone }: StepProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isChecked, setIsChecked] = useState(false);
  const create = useMutation({ mutationFn: createOwner, onSuccess: ({ step }) => onDone(step) });

  function submit(event: FormEvent): void {
    event.preventDefault();
    setIsChecked(true);
    if (isLongEnough(password) && !create.isPending) create.mutate({ email, password });
  }

  return (
    <EntryPage
      title="Tu cuenta"
      text="Serás quien administra esta app."
      notice={create.error && <Notice tone="error">{create.error.message}</Notice>}
    >
      <form className="grid gap-4" onSubmit={submit}>
        <Field
          label="Correo"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={event => setEmail(event.target.value)}
        />
        <NewPasswordField
          label="Contraseña"
          value={password}
          error={isChecked && !isLongEnough(password) ? 'Le faltan caracteres.' : null}
          onChange={event => setPassword(event.target.value)}
        />
        <ActionButton
          type="submit"
          isPending={create.isPending || create.isSuccess}
          pendingLabel="Creando tu cuenta..."
        >
          Crear mi cuenta
        </ActionButton>
      </form>
    </EntryPage>
  );
}
