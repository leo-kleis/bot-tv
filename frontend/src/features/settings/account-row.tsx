import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CircleCheck,
  CircleDashed,
  CircleX,
  type LucideIcon,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import {
  type AccountRole,
  ACCOUNTS_KEY,
  disconnectAccount,
  startConnection,
  type TwitchAccount,
} from '@/api/accounts';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { TwitchIcon } from '@/components/twitch-icon';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { UserAvatar } from '@/components/user-avatar';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { notify } from '@/live';

import { ROLE_LABELS } from './login-result';

const PURPOSE: Record<AccountRole, string> = {
  broadcaster: 'Tu canal: chat, directo, seguidores y moderación.',
  bot: 'Opcional. Responde y modera con su propio nombre.',
};

interface AccountStatus {
  icon: LucideIcon;
  label: string;
  tone: string;
  /** Qué hacer cuando no está bien. */
  advice?: string;
}

function accountStatus(account: TwitchAccount): AccountStatus {
  if (account.user_id === null) {
    return { icon: CircleDashed, label: 'Sin conectar', tone: 'text-muted-foreground' };
  }
  if (account.is_expired) {
    return {
      icon: CircleX,
      label: 'Sesión vencida',
      tone: 'text-destructive',
      advice: 'Twitch cerró la sesión de esta cuenta. Conéctala otra vez.',
    };
  }
  if (account.missing_scopes.length > 0) {
    return {
      icon: TriangleAlert,
      label: 'Faltan permisos',
      tone: 'text-warning',
      advice: 'La app necesita más permisos. Conecta la cuenta otra vez y acéptalos.',
    };
  }
  return { icon: CircleCheck, label: 'Conectada', tone: 'text-success' };
}

/** Lleva a la página de Twitch para entrar con la cuenta de un rol. */
function useConnect(role: AccountRole) {
  const connect = useMutation({
    mutationFn: () => startConnection(role),
    onSuccess: ({ url }) => window.location.assign(url),
    onError: error => notify.error(error.message),
  });
  // Volver con el botón atrás muestra la página como quedó, con el botón todavía esperando.
  const reset = useEffectEvent(() => connect.reset());
  useEffect(() => {
    const listener = (event: PageTransitionEvent) => event.persisted && reset();
    window.addEventListener('pageshow', listener);
    return () => window.removeEventListener('pageshow', listener);
  }, []);
  return { start: () => connect.mutate(), isLeaving: connect.isPending || connect.isSuccess };
}

interface DisconnectButtonProps {
  account: TwitchAccount;
  blocked: boolean;
  /** La cuenta ya no está, y con ella este botón: hay que darle el foco a otro. */
  onDisconnected: () => void;
}

function DisconnectButton({ account, blocked, onDisconnected }: DisconnectButtonProps) {
  const queryClient = useQueryClient();
  const [isAsking, setIsAsking] = useState(false);
  const disconnect = useMutation({
    mutationFn: () => disconnectAccount(account.role),
    onSuccess: async () => {
      notify.success(`Cuenta ${account.username} desconectada.`);
      await queryClient.invalidateQueries({ queryKey: ACCOUNTS_KEY });
      requestAnimationFrame(onDisconnected);
    },
    onError: error => notify.error(error.message),
    onSettled: () => setIsAsking(false),
  });

  return (
    <>
      <Button
        variant="ghost"
        aria-label={`Desconectar ${account.username}`}
        blocked={blocked}
        className="min-h-9 px-3 text-body-sm phone:min-h-11"
        onClick={() => setIsAsking(true)}
      >
        Desconectar
      </Button>
      <ConfirmDialog
        open={isAsking}
        tone="danger"
        title={`¿Desconectar ${account.username}?`}
        description="El bot se detiene y la app olvida esta cuenta. Puedes conectarla de nuevo cuando quieras."
        confirmLabel="Desconectar cuenta"
        pending={disconnect.isPending}
        onConfirm={() => disconnect.mutate()}
        onCancel={() => setIsAsking(false)}
      />
    </>
  );
}

interface AccountRowProps {
  account: TwitchAccount;
  /** La app ya funciona sin ella: su botón no se destaca. */
  isOptional: boolean;
  /** El servidor no deja cambiar las cuentas; la razón está escrita sobre la lista. */
  blocked: boolean;
  /** Qué pasó en el último intento, si no se conectó. */
  failure: string | null;
}

export function AccountRow({ account, isOptional, blocked, failure }: AccountRowProps) {
  const { role, user_id: userId, username } = account;
  const { icon: StatusIcon, label, tone, advice } = accountStatus(account);
  const { start, isLeaving } = useConnect(role);
  const roleLabel = ROLE_LABELS[role];
  const isConnected = userId !== null;
  // Con la cuenta en orden no hay nada que conectar: el botón solo confundiría.
  const needsConnection = !isConnected || advice !== undefined;
  const connectRef = useRef<HTMLButtonElement>(null);
  const connectLabel = isLeaving
    ? 'Abriendo Twitch...'
    : isConnected
      ? 'Volver a conectar'
      : 'Conectar';

  return (
    <li className="grid gap-3 border-t border-line-soft py-4 first:border-t-0 first:pt-1 last:pb-0 short:py-2.5">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3">
        {isConnected ? (
          <UserAvatar
            userId={userId}
            name={username ?? ''}
            color={role === 'bot' ? 'var(--role-bot)' : 'var(--highlight)'}
            className="size-11 text-body-lg phone:size-11 phone:text-body-lg short:size-9"
          />
        ) : (
          <span className="grid size-11 shrink-0 place-items-center rounded-full border border-dashed border-line text-muted-foreground short:size-9">
            <UserRound aria-hidden="true" className="size-5" />
          </span>
        )}
        <div className="min-w-40 flex-1">
          <h3 className="flex flex-wrap items-baseline gap-x-2 text-body font-bold">
            {roleLabel}
            {username && <span className="font-medium text-soft-foreground">{username}</span>}
          </h3>
          <p className="text-body-sm text-muted-foreground">{PURPOSE[role]}</p>
          <p
            className={cn(
              'mt-1 flex flex-wrap items-center gap-x-1.5 text-body-sm font-semibold',
              tone
            )}
          >
            <StatusIcon aria-hidden="true" className="size-4 shrink-0" />
            {label}
            {isConnected && !advice && account.connected_at && (
              <span className="font-normal text-muted-foreground">
                desde el {formatDate(account.connected_at)}
              </span>
            )}
          </p>
          {advice && <p className="mt-0.5 text-body-sm text-soft-foreground">{advice}</p>}
        </div>
        <div className="flex flex-wrap gap-2 phone:w-full phone:*:flex-1">
          {isConnected && (
            <DisconnectButton
              account={account}
              blocked={blocked || isLeaving}
              onDisconnected={() => connectRef.current?.focus()}
            />
          )}
          {needsConnection && (
            <Button
              ref={connectRef}
              // Destacado igual en las dos cuentas, salvo la opcional que nunca se conectó.
              variant={isConnected || !isOptional ? 'default' : 'secondary'}
              aria-label={`${connectLabel} ${roleLabel}`}
              blocked={blocked || isLeaving}
              className="min-h-9 px-3.5 text-body-sm phone:min-h-11"
              onClick={start}
            >
              {isLeaving ? <Spinner aria-hidden="true" /> : <TwitchIcon className="size-4" />}
              {connectLabel}
            </Button>
          )}
        </div>
      </div>
      {failure && (
        <Alert variant="destructive" className="px-3.5 py-2.5">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="text-body-sm">{failure}</AlertDescription>
        </Alert>
      )}
    </li>
  );
}
