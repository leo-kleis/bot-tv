import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Contact, Database, Globe, KeyRound, Power } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';

import {
  changeContact,
  changeRetention,
  changeTwitchApp,
  copyMasterKey,
  SERVER_KEY,
  serverQuery,
  type ServerState,
  setPublicAddress,
} from '@/api/admin';
import { exitBot } from '@/api/system';
import { ActionButton } from '@/components/action-button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Field, PasswordField } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { ReturnAddress } from '@/components/outside-pieces';
import { LineButton, Section, SettingLine } from '@/components/section';
import { SelectField } from '@/components/select-field';
import { TwitchIcon } from '@/components/twitch-icon';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { ErrorState, LoadingState } from '@/components/view-states';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { saveFile } from '@/lib/download';
import { focusFirstField } from '@/lib/focus';
import { formatDate, formatDays, formatNumber } from '@/lib/format';
import { hasSpaces, MAX_KEY_LENGTH, NO_SPACES } from '@/lib/key-text';
import { MASTER_KEY_FILE } from '@/lib/master-key';
import { dispatch, notify } from '@/live';

import { MailSection } from './mail-section';

const AUDIT_DAYS = [90, 180, 365, 730] as const;
const LOG_DAYS = [7, 30, 90] as const;
const MAX_CONTACT = 200;

interface FormProps {
  server: ServerState;
  onDone: () => void;
}

/** Vuelve a pedir cómo está el servidor y cierra la ventana. */
function useFinish(onDone: () => void) {
  const queryClient = useQueryClient();
  return (message: string) => {
    notify.success(message);
    void queryClient.invalidateQueries({ queryKey: SERVER_KEY });
    onDone();
  };
}

function TwitchForm({ server, onDone }: FormProps) {
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  const finish = useFinish(onDone);
  const change = useMutation({
    mutationFn: changeTwitchApp,
    onSuccess: ({ needs_linking: needsLinking }) =>
      finish(
        needsLinking
          ? 'Aplicación cambiada. Cada cuenta tiene que volver a conectar su Twitch.'
          : 'Secreto cambiado.'
      ),
  });
  const isReady = id !== '' && secret !== '' && !hasSpaces(id) && !hasSpaces(secret);

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (isReady && !change.isPending) change.mutate({ client_id: id, client_secret: secret });
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {change.error && <Notice tone="error">{change.error.message}</Notice>}
      <Notice tone="warning">
        Con otra aplicación, todas las cuentas tienen que volver a conectar su Twitch.
      </Notice>
      <div className="grid gap-1.5">
        <p className="text-body-sm font-semibold">Dirección de retorno en Twitch</p>
        {server.redirect_uris[0] && <ReturnAddress address={server.redirect_uris[0]} />}
      </div>
      <Field
        label="Id. de cliente"
        autoComplete="off"
        spellCheck={false}
        maxLength={MAX_KEY_LENGTH}
        value={id}
        error={hasSpaces(id) ? NO_SPACES : null}
        onChange={event => setId(event.target.value)}
      />
      <PasswordField
        label="Secreto de cliente"
        isNew
        maxLength={MAX_KEY_LENGTH}
        value={secret}
        error={hasSpaces(secret) ? NO_SPACES : null}
        onChange={event => setSecret(event.target.value)}
      />
      <ActionButton
        type="submit"
        isPending={change.isPending}
        pendingLabel="Comprobando..."
        blocked={!isReady}
      >
        Guardar
      </ActionButton>
    </form>
  );
}

function AddressForm({ server, onDone }: FormProps) {
  const finish = useFinish(onDone);
  const change = useMutation({
    mutationFn: setPublicAddress,
    onSuccess: () => finish('Dirección cambiada.'),
  });
  const isSame = server.public_url === server.here;
  return (
    <div className="grid gap-4">
      {change.error && <Notice tone="error">{change.error.message}</Notice>}
      <p className="text-body-sm text-soft-foreground">
        {isSame
          ? 'Estás usando la dirección pública. Para cambiarla, abre la app con la nueva y vuelve aquí.'
          : 'Los enlaces de los correos llevarán a la dirección con que estás usando la app.'}
      </p>
      <p className="rounded-lg border border-line-soft bg-well px-3 py-2.5 font-mono text-body-sm wrap-anywhere">
        {server.here}
      </p>
      {!isSame && (
        <>
          <Notice tone="warning">
            Las llaves de acceso creadas en la dirección anterior dejan de servir: cada persona
            tiene que agregar otra.
          </Notice>
          <div className="grid gap-1.5">
            <p className="text-body-sm font-semibold">
              Agrégalas como direcciones de retorno en Twitch y en Google
            </p>
            {server.redirect_uris.map(address => (
              <ReturnAddress key={address} address={address} />
            ))}
          </div>
          <ActionButton
            isPending={change.isPending}
            pendingLabel="Guardando..."
            onClick={() => change.mutate()}
          >
            Usar esta dirección
          </ActionButton>
        </>
      )}
    </div>
  );
}

function toOptions(days: readonly number[], current: number) {
  // Una definida antes en el servidor puede no estar en la lista.
  const all = days.includes(current) ? days : [...days, current].sort((a, b) => a - b);
  return all.map(value => ({ value: String(value), label: formatDays(value) }));
}

function RetentionForm({ server, onDone }: FormProps) {
  const [auditDays, setAuditDays] = useState(String(server.audit_days));
  const [logDays, setLogDays] = useState(String(server.log_days));
  const finish = useFinish(onDone);
  const change = useMutation({
    mutationFn: changeRetention,
    onSuccess: () => finish('Plazos cambiados.'),
  });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!change.isPending) {
      change.mutate({ audit_days: Number(auditDays), log_days: Number(logDays) });
    }
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {change.error && <Notice tone="error">{change.error.message}</Notice>}
      <div className="grid gap-1.5">
        <Label htmlFor="audit-days">Actividad</Label>
        <SelectField
          id="audit-days"
          className="w-full"
          value={auditDays}
          onValueChange={setAuditDays}
          options={toOptions(AUDIT_DAYS, server.audit_days)}
        />
        <p className="text-caption text-muted-foreground">
          Vale para lo que se anote desde ahora, y lo dice el aviso de privacidad.
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="log-days">Registros</Label>
        <SelectField
          id="log-days"
          className="w-full"
          value={logDays}
          onValueChange={setLogDays}
          options={toOptions(LOG_DAYS, server.log_days)}
        />
      </div>
      <ActionButton type="submit" isPending={change.isPending} pendingLabel="Guardando...">
        Guardar
      </ActionButton>
    </form>
  );
}

function ContactForm({ server, onDone }: FormProps) {
  const [contact, setContact] = useState(server.contact ?? '');
  const finish = useFinish(onDone);
  const change = useMutation({
    mutationFn: changeContact,
    onSuccess: () => finish(contact.trim() ? 'Contacto cambiado.' : 'Contacto quitado.'),
  });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!change.isPending) change.mutate(contact.trim());
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {change.error && <Notice tone="error">{change.error.message}</Notice>}
      <Field
        label="Correo, enlace o nombre de usuario"
        autoComplete="off"
        maxLength={MAX_CONTACT}
        value={contact}
        hint="Lo ve cualquiera que abra el aviso de privacidad, aunque no tenga cuenta."
        onChange={event => setContact(event.target.value)}
      />
      <ActionButton type="submit" isPending={change.isPending} pendingLabel="Guardando...">
        Guardar
      </ActionButton>
    </form>
  );
}

const FORMS = {
  twitch: {
    title: 'Aplicación de Twitch',
    text: 'Con ella las cuentas dan permiso a la app.',
    Form: TwitchForm,
  },
  address: {
    title: 'Dirección pública',
    text: 'A dónde llevan los enlaces de los correos.',
    Form: AddressForm,
  },
  retention: {
    title: 'Cuánto se guarda',
    text: 'Después de ese plazo se borra solo.',
    Form: RetentionForm,
  },
  contact: {
    title: 'Contacto para datos personales',
    text: 'Dónde pedir que se vean, se corrijan o se borren.',
    Form: ContactForm,
  },
} as const;

function DatabaseUse({ database }: Pick<ServerState, 'database'>) {
  const { operations, limit } = database;
  const text = limit
    ? `${formatNumber(operations)} de ${formatNumber(limit)}`
    : formatNumber(operations);
  const bar: ReactNode = limit && (
    <Progress
      value={Math.min(100, (operations / limit) * 100)}
      aria-label="Uso de la base este mes"
      aria-valuetext={`${text} operaciones`}
    />
  );
  return (
    <div className="border-t border-line-soft py-3.5 first:border-t-0 first:pt-1">
      <SettingLine
        icon={<Database />}
        title="Uso de la base este mes"
        value={`${text} operaciones${limit ? ' del plan gratis de Prisma' : ''}, contadas por este servidor`}
      />
      {bar && <div className="mt-3">{bar}</div>}
    </div>
  );
}

/** Lo que es de todo el servidor, y no de una cuenta. */
export function ServerSection() {
  const queryClient = useQueryClient();
  const { data: server, error, refetch } = useQuery(serverQuery());
  const [opened, setOpened] = useState<keyof typeof FORMS | null>(null);
  // Lo último que se abrió sigue a la vista mientras la ventana se cierra.
  const [shown, setShown] = useState<keyof typeof FORMS>('twitch');
  const [isAsking, setIsAsking] = useState(false);
  const close = () => setOpened(null);
  useBackToClose(opened !== null, close);
  const copy = useMutation({
    mutationFn: copyMasterKey,
    onSuccess: text => {
      saveFile(new Blob([text], { type: 'text/plain' }), MASTER_KEY_FILE);
      notify.success('Descargamos la clave maestra. Guárdala fuera de este computador.');
      void queryClient.invalidateQueries({ queryKey: SERVER_KEY });
    },
    onError: failure => notify.error(failure.message),
  });
  const shutDown = useMutation({
    mutationFn: exitBot,
    onSuccess: () => dispatch({ type: 'bot/exited' }),
    onError: failure => notify.error(failure.message),
  });

  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!server) return <LoadingState>Cargando...</LoadingState>;

  function open(form: keyof typeof FORMS): void {
    setShown(form);
    setOpened(form);
  }

  const { title, text, Form } = FORMS[shown];
  const others = server.online - 1;
  return (
    <>
      <Section title="Servicios">
        <div>
          <SettingLine
            icon={<TwitchIcon />}
            title="Aplicación de Twitch"
            value={
              server.twitch_id_end
                ? `Definida · Id. de cliente terminado en ${server.twitch_id_end}`
                : 'Sin definir: ninguna cuenta puede conectar su Twitch'
            }
          >
            <LineButton
              variant="secondary"
              aria-label="Cambiar la aplicación de Twitch"
              onClick={() => open('twitch')}
            >
              Cambiar
            </LineButton>
          </SettingLine>
          <SettingLine
            icon={<Globe />}
            title="Dirección pública"
            value={server.public_url ?? 'Sin definir: los correos no pueden llevar enlaces'}
          >
            <LineButton
              variant="secondary"
              aria-label="Cambiar la dirección pública"
              onClick={() => open('address')}
            >
              Cambiar
            </LineButton>
          </SettingLine>
        </div>
      </Section>
      <MailSection sentToday={server.mail.sent_today} limit={server.mail.limit} />
      <Section title="Datos">
        <div>
          <DatabaseUse database={server.database} />
          <SettingLine
            icon={<Clock />}
            title="Cuánto se guarda"
            value={`Actividad: ${formatDays(server.audit_days)} · Registros: ${formatDays(server.log_days)}`}
          >
            <LineButton
              variant="secondary"
              aria-label="Cambiar cuánto se guarda"
              onClick={() => open('retention')}
            >
              Cambiar
            </LineButton>
          </SettingLine>
          <SettingLine
            icon={<Contact />}
            title="Contacto para datos personales"
            value={server.contact ?? 'Sin definir: el aviso de privacidad pide contestar un correo'}
          >
            <LineButton
              variant="secondary"
              aria-label="Cambiar el contacto para datos personales"
              onClick={() => open('contact')}
            >
              Cambiar
            </LineButton>
          </SettingLine>
          <SettingLine
            icon={<KeyRound />}
            title="Clave maestra"
            value={
              server.key_copied_at
                ? `Copia descargada el ${formatDate(server.key_copied_at)}`
                : 'Abre todo lo cifrado. Sin una copia, no se puede instalar en otro equipo'
            }
          >
            <LineButton
              variant="secondary"
              aria-label="Descargar la clave maestra"
              blocked={copy.isPending}
              onClick={() => copy.mutate()}
            >
              Descargar
            </LineButton>
          </SettingLine>
        </div>
      </Section>
      <Section title="Servidor">
        <SettingLine icon={<Power />} title="Apagar" value="Se cierra para todas las cuentas">
          <LineButton
            variant="ghost"
            aria-label="Apagar el servidor"
            blocked={shutDown.isPending}
            onClick={() => setIsAsking(true)}
          >
            Apagar
          </LineButton>
        </SettingLine>
      </Section>
      <Dialog open={opened !== null} onOpenChange={isOpen => !isOpen && close()}>
        <DialogContent onOpenAutoFocus={focusFirstField}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{text}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-5 phone:p-3.5 short:p-3.5">
            <Form server={server} onDone={close} />
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={isAsking}
        tone="danger"
        title="¿Apagar el servidor?"
        description={
          others > 0
            ? `Hay ${others === 1 ? 'otra cuenta conectada' : `${formatNumber(others)} cuentas más conectadas`}. Nadie podrá entrar hasta que lo enciendas en el computador.`
            : 'Nadie podrá entrar hasta que lo enciendas en el computador.'
        }
        confirmLabel="Apagar"
        pending={shutDown.isPending}
        onConfirm={() => shutDown.mutate(undefined, { onSettled: () => setIsAsking(false) })}
        onCancel={() => setIsAsking(false)}
      />
    </>
  );
}
