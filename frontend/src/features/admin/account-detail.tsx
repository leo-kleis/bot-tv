import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { ACCOUNTS_KEY, accountQuery, closeSessions, setAccountActive } from '@/api/admin';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Drawer } from '@/components/drawer';
import { LineButton, SettingLine } from '@/components/section';
import { ErrorState, LoadingState } from '@/components/view-states';
import { formatDate, formatNumber } from '@/lib/format';
import { ADMIN_PATHS } from '@/lib/paths';
import { SIGN_IN_METHODS } from '@/lib/sign-in-methods';
import { notify } from '@/live';

import { describeLastSeen } from './describe';
import { AccountState, Facts } from './pieces';

function Sheet({ number }: { number: number }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: account, error, refetch } = useQuery(accountQuery(number));
  const [isAsking, setIsAsking] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ACCOUNTS_KEY });
  const close = useMutation({
    mutationFn: closeSessions,
    onSuccess: (_, { session }) => {
      notify.success(session ? 'Sesión cerrada.' : 'Sesiones cerradas.');
      return refresh();
    },
    onError: failure => notify.error(failure.message),
  });
  const change = useMutation({
    mutationFn: setAccountActive,
    onSuccess: (_, { isActive }) => {
      notify.success(isActive ? 'Cuenta reactivada.' : 'Cuenta suspendida.');
      return refresh();
    },
    onError: failure => notify.error(failure.message),
  });

  if (error) {
    return <ErrorState className="m-5" message={error.message} onRetry={() => void refetch()} />;
  }
  if (!account) return <LoadingState>Cargando la cuenta...</LoadingState>;

  // La propia, con la que se está mirando esto, no se cierra desde aquí.
  const others = account.sessions.filter(session => !session.is_current);
  return (
    <div className="flex-1 overflow-y-auto p-5 short:p-4">
      <Facts
        rows={[
          ['Correo', account.email],
          ['Canal', account.channel ?? 'Sin canal'],
          ['Estado', <AccountState key="state" account={account} />],
          ['Último acceso', describeLastSeen(account)],
          ['Acciones hoy', formatNumber(account.today.actions)],
          ['Rechazadas hoy', formatNumber(account.today.errors)],
          ['Consultas al agente hoy', formatNumber(account.today.questions)],
        ]}
      />
      <h3 className="mt-6 mb-1 text-body font-bold">Dispositivos</h3>
      {account.sessions.length === 0 && (
        <p className="text-body-sm text-muted-foreground">Sin sesiones abiertas.</p>
      )}
      {account.sessions.map(session => (
        <SettingLine
          key={session.id}
          title={session.is_current ? `${session.device} · Este dispositivo` : session.device}
          value={`${session.address} · Entró el ${formatDate(session.created_at)}, ${SIGN_IN_METHODS[session.method]}`}
        >
          {!session.is_current && (
            <LineButton
              variant="ghost"
              aria-label={`Cerrar la sesión de ${session.device}`}
              blocked={close.isPending}
              onClick={() => close.mutate({ number, session: session.id })}
            >
              Cerrar sesión
            </LineButton>
          )}
        </SettingLine>
      ))}
      <div className="mt-6 flex flex-wrap gap-2 border-t pt-5">
        <LineButton
          variant="secondary"
          onClick={() => void navigate(`${ADMIN_PATHS.activity}?cuenta=${number}`)}
        >
          Ver su actividad
        </LineButton>
        {others.length > 0 && (
          <LineButton
            variant="secondary"
            blocked={close.isPending}
            onClick={() => close.mutate({ number })}
          >
            {account.is_owner ? 'Cerrar las demás sesiones' : 'Cerrar sus sesiones'}
          </LineButton>
        )}
        {!account.is_owner && (
          <LineButton
            variant="ghost"
            blocked={change.isPending}
            onClick={() =>
              account.is_active ? setIsAsking(true) : change.mutate({ number, isActive: true })
            }
          >
            {account.is_active ? 'Suspender' : 'Reactivar'}
          </LineButton>
        )}
      </div>
      <ConfirmDialog
        open={isAsking}
        tone="danger"
        title={`¿Suspender a ${account.name}?`}
        description="Se cierran sus sesiones y su bot, y no puede volver a entrar. Sus datos no se borran."
        confirmLabel="Suspender cuenta"
        onConfirm={() => {
          // Se cierra antes: puede abrirse la ventana que confirma quién es.
          setIsAsking(false);
          change.mutate({ number, isActive: false });
        }}
        onCancel={() => setIsAsking(false)}
      />
    </div>
  );
}

/** La ficha de una cuenta: qué tiene abierto, y cómo cortarle el acceso. */
export function AccountDetail({ number, onClose }: { number: number | null; onClose: () => void }) {
  // La última sigue a la vista mientras el panel se cierra.
  const [shown, setShown] = useState(number);
  if (number !== null && number !== shown) setShown(number);
  const { data } = useQuery({ ...accountQuery(shown ?? 0), enabled: shown !== null });
  return (
    <Drawer
      open={number !== null}
      onClose={onClose}
      title={data?.name ?? 'Cuenta'}
      closeLabel="Cerrar la cuenta"
    >
      {shown !== null && <Sheet key={shown} number={shown} />}
    </Drawer>
  );
}
