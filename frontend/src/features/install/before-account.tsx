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
import { EmailField, Field, NewPasswordFields } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { isAllowedEmail } from '@/lib/email';

/** Todavía no se escribe nada: no se puede enviar, pero tampoco es un error. */
const EMPTY = '';
const MAX_CODE_LENGTH = 64;
/** Tres grupos de cuatro; los guiones se pueden omitir. */
const CODE_FORMAT = /^[a-z0-9]{4}[- ]?[a-z0-9]{4}[- ]?[a-z0-9]{4}$/i;
const MAX_ADDRESS_LENGTH = 2048;
const DATABASE_FORMAT = /^postgres(ql)?:\/\/\S+$/i;
/** 32 bytes en base64, después de "btv1-". */
const MASTER_KEY_FORMAT = /^btv1-[\w-]{43}=$/;
const MASTER_KEY_LENGTH = 49;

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
  maxLength: number;
  /** Qué está mal en lo escrito; null si se puede enviar. */
  check: (value: string) => string | null;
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
  maxLength,
  check,
  save,
  onDone,
}: OneFieldStepProps) {
  const [typed, setTyped] = useState('');
  const [isLeft, setIsLeft] = useState(false);
  const value = typed.trim();
  const problem = check(value);
  const send = useMutation({ mutationFn: save, onSuccess: ({ step }) => onDone(step) });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!send.isPending) send.mutate(value);
  }

  return (
    <EntryPage title={title} text={text}>
      <form className="grid gap-5" onSubmit={submit}>
        <Field
          label={label}
          hint={hint}
          error={(isLeft && value ? problem : null) ?? send.error?.message}
          type={isSecret ? 'password' : 'text'}
          // Con "off", el navegador igual llena una contraseña guardada.
          autoComplete={isSecret ? 'new-password' : 'off'}
          autoCapitalize="none"
          spellCheck={false}
          required
          placeholder={placeholder}
          className={className}
          maxLength={maxLength}
          value={typed}
          onBlur={() => setIsLeft(true)}
          onChange={event => {
            setTyped(event.target.value);
            // Lo que respondió el servidor era sobre lo anterior.
            if (send.isError) send.reset();
          }}
        />
        <ActionButton
          type="submit"
          isPending={send.isPending}
          pendingLabel={pendingLabel}
          blocked={problem !== null}
        >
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
  // El que se define en el hosting lo elige cada persona.
  const hasFormat = Boolean(state.code_file) || state.has_code_file === true;
  return (
    <OneFieldStep
      title="Instalar bot-tv"
      text={<>{whereIsCode(state)} Así solo puede instalar quien tiene acceso a este servidor.</>}
      label="Código"
      placeholder={hasFormat ? 'XXXX-XXXX-XXXX' : undefined}
      maxLength={MAX_CODE_LENGTH}
      check={code => {
        if (!code) return EMPTY;
        return hasFormat && !CODE_FORMAT.test(code) ? 'Son 12 letras y números.' : null;
      }}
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
      maxLength={MAX_ADDRESS_LENGTH}
      check={address => {
        if (!address) return EMPTY;
        return DATABASE_FORMAT.test(address)
          ? null
          : 'Empieza con postgres:// o postgresql:// y no lleva espacios.';
      }}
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
      hint={`Empieza con btv1- y tiene ${MASTER_KEY_LENGTH} caracteres.`}
      maxLength={MASTER_KEY_LENGTH}
      check={key => {
        if (!key) return EMPTY;
        return MASTER_KEY_FORMAT.test(key) ? null : 'Revisa que esté copiada completa.';
      }}
      pendingLabel="Comprobando..."
      save={openWithMasterKey}
      onDone={onDone}
    />
  );
}

export function OwnerStep({ onDone }: StepProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState<string | null>(null);
  const create = useMutation({ mutationFn: createOwner, onSuccess: ({ step }) => onDone(step) });

  let missing: string | null = null;
  if (!isAllowedEmail(email)) missing = 'Falta un correo de Gmail.';
  else if (!password) missing = 'Falta la contraseña, escrita igual dos veces.';

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (missing === null && password && !create.isPending) create.mutate({ email, password });
  }

  return (
    <EntryPage
      title="Tu cuenta"
      text="Serás quien administra esta app."
      notice={create.error && <Notice tone="error">{create.error.message}</Notice>}
    >
      <form className="grid gap-4" onSubmit={submit}>
        <EmailField
          label="Correo"
          autoComplete="username"
          value={email}
          onChange={event => setEmail(event.target.value)}
        />
        <NewPasswordFields label="Contraseña" onChange={setPassword} />
        <ActionButton
          type="submit"
          isPending={create.isPending || create.isSuccess}
          pendingLabel="Creando tu cuenta..."
          missing={missing}
        >
          Crear mi cuenta
        </ActionButton>
      </form>
    </EntryPage>
  );
}
