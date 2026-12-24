import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Laptop, Smartphone } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import {
  changeProtection,
  closeDevice,
  closeOtherDevices,
  type Device,
  DEVICES_KEY,
  devicesQuery,
  type Me,
  ME_KEY,
  meQuery,
  type Protection,
} from '@/api/me';
import {
  addPasskey,
  type Passkey,
  PASSKEYS_KEY,
  passkeysQuery,
  removePasskey,
} from '@/api/passkeys';
import { sessionQuery } from '@/api/session';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { LineButton, Section, SettingLine } from '@/components/section';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { ErrorState, LoadingState } from '@/components/view-states';
import { formatDate } from '@/lib/format';
import { describePasskeyError } from '@/lib/passkey-error';
import { notify } from '@/live';

interface RemovableProps {
  /** La línea ya no está, y con ella el botón que tenía el foco. */
  onRemoved: () => void;
}

function describePasskey(passkey: Passkey): string {
  const used = passkey.last_used_at ? `Usada el ${formatDate(passkey.last_used_at)}` : 'Sin usar';
  return `Agregada el ${formatDate(passkey.created_at)} · ${used} · Sirve en ${passkey.site}`;
}

function PasskeyLine({ passkey, onRemoved }: RemovableProps & { passkey: Passkey }) {
  const queryClient = useQueryClient();
  const [isAsking, setIsAsking] = useState(false);
  const remove = useMutation({
    mutationFn: () => removePasskey(passkey.id),
    onSuccess: async () => {
      notify.success(`Quitaste la llave ${passkey.name}.`);
      await queryClient.invalidateQueries({ queryKey: PASSKEYS_KEY });
      onRemoved();
    },
    onError: error => notify.error(error.message),
  });
  return (
    <SettingLine icon={<KeyRound />} title={passkey.name} value={describePasskey(passkey)}>
      <LineButton
        variant="ghost"
        aria-label={`Quitar la llave ${passkey.name}`}
        blocked={remove.isPending}

        onClick={() => setIsAsking(true)}
      >
        Quitar
      </LineButton>
      <ConfirmDialog
        open={isAsking}
        tone="danger"
        title={`¿Quitar la llave ${passkey.name}?`}
        description="Ya no podrás entrar con ella. Puedes agregar otra cuando quieras."
        confirmLabel="Quitar llave"
        onConfirm={() => {
          // Antes de seguir se puede pedir confirmar quién es, en otra ventana.
          setIsAsking(false);
          remove.mutate();
        }}
        onCancel={() => setIsAsking(false)}
      />
    </SettingLine>
  );
}

function Passkeys() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const queryClient = useQueryClient();
  const { data: passkeys, error, refetch } = useQuery(passkeysQuery());
  const canUse = useQuery(sessionQuery()).data?.can_use_passkey ?? false;
  const canAdd = canUse && browserSupportsWebAuthn();
  const add = useMutation({
    mutationFn: addPasskey,
    onSuccess: () => {
      notify.success('Llave de acceso agregada. Ya puedes entrar con ella.');
      void queryClient.invalidateQueries({ queryKey: PASSKEYS_KEY });
    },
    onError: cause => notify.error(describePasskeyError(cause, true)),
  });

  return (
    <Section
      title="Llaves de acceso"
      headingRef={headingRef}
      extra={
        canAdd && (
          <LineButton
            variant="secondary"
            blocked={add.isPending}

            onClick={() => add.mutate()}
          >
            {add.isPending && <Spinner aria-hidden="true" />}
            {add.isPending ? 'Esperando la llave...' : 'Agregar llave'}
          </LineButton>
        )
      }
    >
      <p className="text-body-sm text-muted-foreground">
        Entra con la huella, el rostro o el PIN de este equipo, sin escribir la contraseña.
        {!canAdd && ' Solo se pueden agregar en la dirección pública de la app o en localhost.'}
      </p>
      {error && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {passkeys && passkeys.length > 0 && (
        <div>
          {passkeys.map(passkey => (
            <PasskeyLine
              key={passkey.id}
              passkey={passkey}
              onRemoved={() => headingRef.current?.focus()}
            />
          ))}
        </div>
      )}
    </Section>
  );
}

const METHODS: Record<Device['method'], string> = {
  password: 'con contraseña',
  twitch: 'con Twitch',
  passkey: 'con llave de acceso',
  link: 'al confirmar el correo',
  install: 'al instalar la app',
};
const PHONE = /Android|iPhone|iPad/;

function DeviceLine({ device, onRemoved }: RemovableProps & { device: Device }) {
  const queryClient = useQueryClient();
  const { id, name, address, method, created_at: createdAt, is_current: isCurrent } = device;
  const close = useMutation({
    mutationFn: closeDevice,
    onSuccess: async () => {
      notify.success(`Sesión cerrada en ${name}.`);
      await queryClient.invalidateQueries({ queryKey: DEVICES_KEY });
      onRemoved();
    },
    onError: error => notify.error(error.message),
  });
  return (
    <SettingLine
      icon={PHONE.test(name) ? <Smartphone /> : <Laptop />}
      title={
        <>
          {name}
          {isCurrent && <span className="font-normal text-success"> · Este dispositivo</span>}
        </>
      }
      value={`${address} · Entró el ${formatDate(createdAt)}, ${METHODS[method]}`}
    >
      {!isCurrent && id && (
        <LineButton
          variant="ghost"
          aria-label={`Cerrar sesión en ${name}, ${address}`}
          blocked={close.isPending}

          onClick={() => close.mutate(id)}
        >
          Cerrar sesión
        </LineButton>
      )}
    </SettingLine>
  );
}

function Devices() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const queryClient = useQueryClient();
  const { data: devices, error, refetch } = useQuery(devicesQuery());
  const [isAsking, setIsAsking] = useState(false);
  const others = devices?.filter(device => !device.is_current).length ?? 0;
  const close = useMutation({
    mutationFn: closeOtherDevices,
    onSuccess: async () => {
      notify.success('Cerramos las demás sesiones.');
      await queryClient.invalidateQueries({ queryKey: DEVICES_KEY });
      headingRef.current?.focus();
    },
    onError: cause => notify.error(cause.message),
    onSettled: () => setIsAsking(false),
  });

  return (
    <Section
      title="Dispositivos"
      headingRef={headingRef}
      extra={
        others > 0 && (
          <LineButton variant="secondary" onClick={() => setIsAsking(true)}>
            Cerrar los demás
          </LineButton>
        )
      }
    >
      {error && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {!devices && !error && <LoadingState className="h-auto">Cargando...</LoadingState>}
      {devices && (
        <div>
          {devices.map(device => (
            <DeviceLine
              key={`${device.id}${device.created_at}`}
              device={device}
              onRemoved={() => headingRef.current?.focus()}
            />
          ))}
        </div>
      )}
      <ConfirmDialog
        open={isAsking}
        tone="warning"
        title="¿Cerrar las demás sesiones?"
        description={`${others === 1 ? 'Se cierra 1 sesión' : `Se cierran ${others} sesiones`}. Este dispositivo sigue abierto.`}
        confirmLabel="Cerrar sesiones"
        pending={close.isPending}
        onConfirm={() => close.mutate()}
        onCancel={() => setIsAsking(false)}
      />
    </Section>
  );
}

function ProtectionLine({
  me,
  name,
  title,
  text,
}: {
  me: Me;
  name: Protection;
  title: string;
  text: string;
}) {
  const queryClient = useQueryClient();
  const id = useId();
  const change = useMutation({
    mutationFn: changeProtection,
    onError: error => notify.error(error.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ME_KEY }),
  });
  // Mientras se guarda se muestra lo elegido; si falla, vuelve a lo que dice el servidor.
  const isOn = change.isPending ? change.variables.on : me[name];
  return (
    <div className="flex items-center gap-4 border-t border-line-soft py-3.5 first:border-t-0 first:pt-1 last:pb-0">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block text-body font-semibold">{title}</span>
        <span id={`${id}-text`} className="block text-body-sm text-muted-foreground">
          {text}
        </span>
      </label>
      <Switch
        id={id}
        aria-describedby={`${id}-text`}
        checked={isOn}
        // Desactivarlo mientras se guarda le quitaría el foco a quien usa el teclado.
        onCheckedChange={on => {
          if (!change.isPending) change.mutate({ name, on });
        }}
      />
    </div>
  );
}

function Protections() {
  const { data: me } = useQuery(meQuery());
  const isOwner = useQuery(sessionQuery()).data?.account?.is_owner ?? false;
  if (!me) return null;
  return (
    <Section title="Refuerzos">
      <div>
        <ProtectionLine
          me={me}
          name="only_strong_sign_in"
          title="Entrar solo con Twitch o llave"
          text={`La contraseña deja de servir para entrar.${isOwner ? ' Recomendado para ti, que administras la app.' : ''}`}
        />
        <ProtectionLine
          me={me}
          name="code_on_new_device"
          title="Código al correo en un equipo nuevo"
          text="Se pide después de la contraseña, solo la primera vez en cada equipo."
        />
      </div>
    </Section>
  );
}

/** Con qué se entra, desde dónde se ha entrado y los refuerzos. */
export function SecuritySection() {
  return (
    <>
      <Passkeys />
      <Devices />
      <Protections />
    </>
  );
}
