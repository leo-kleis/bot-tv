import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { ACCOUNTS_KEY, accountQuery, type ActivityRow, closeSessions } from '@/api/admin';
import { Drawer } from '@/components/drawer';
import { LineButton } from '@/components/section';
import { formatDate, formatDay, formatTimeWithSeconds } from '@/lib/format';
import { SIGN_IN_METHODS } from '@/lib/sign-in-methods';
import { notify } from '@/live';

import { Facts, Outcome } from './pieces';

/** De qué entrada salió, si sigue abierta. */
function SessionActions({ row }: { row: ActivityRow }) {
  const queryClient = useQueryClient();
  const number = row.account_number;
  const { data } = useQuery({
    ...accountQuery(number ?? 0),
    enabled: number !== null && row.session_id !== null,
  });
  const close = useMutation({
    mutationFn: closeSessions,
    onSuccess: () => {
      notify.success('Sesión cerrada.');
      void queryClient.invalidateQueries({ queryKey: ACCOUNTS_KEY });
    },
    onError: error => notify.error(error.message),
  });
  const session = data?.sessions.find(item => item.id === row.session_id);
  if (!session || number === null) return null;
  return (
    <div className="mt-6 border-t pt-5">
      <p className="mb-3 text-body-sm text-muted-foreground">
        Esa sesión sigue abierta: entró el {formatDate(session.created_at)},{' '}
        {SIGN_IN_METHODS[session.method]}.
      </p>
      {session.is_current ? (
        <p className="text-body-sm">Es la que estás usando.</p>
      ) : (
        <LineButton
          variant="secondary"
          blocked={close.isPending}
          onClick={() => close.mutate({ number, session: session.id })}
        >
          {close.isPending ? 'Cerrando...' : 'Cerrar esa sesión'}
        </LineButton>
      )}
    </div>
  );
}

export function ActivityDetail({
  row,
  onClose,
  onSeeAccount,
}: {
  row: ActivityRow | null;
  onClose: () => void;
  onSeeAccount: (account: string) => void;
}) {
  // Lo último que se abrió sigue a la vista mientras el panel se cierra.
  const [shown, setShown] = useState(row);
  if (row && row !== shown) setShown(row);
  return (
    <Drawer
      open={row !== null}
      onClose={onClose}
      title={shown ? `${shown.who}: ${shown.label.toLowerCase()}` : ''}
      description={shown && `${formatDay(shown.at)}, ${formatTimeWithSeconds(shown.at)}`}
      closeLabel="Cerrar el detalle"
    >
      {shown && (
        <div className="flex-1 overflow-y-auto p-5 short:p-4">
          <Facts
            rows={[
              ...(shown.target ? [['Sobre', shown.target] as const] : []),
              ['Grupo', shown.category_label],
              ['Resultado', <Outcome key="outcome" outcome={shown.outcome} />],
              ...(shown.reason ? [['Motivo', shown.reason] as const] : []),
              ...shown.detail,
              ['Dispositivo', shown.device ?? 'No se sabe'],
              ['Dirección', shown.address ?? 'No se sabe'],
            ]}
          />
          <SessionActions row={shown} />
          <div className="mt-6 border-t pt-5">
            <LineButton
              variant="secondary"
              onClick={() => {
                onSeeAccount(String(shown.account_number ?? 0));
                onClose();
              }}
            >
              Ver todo lo de {shown.who}
            </LineButton>
          </div>
        </div>
      )}
    </Drawer>
  );
}
