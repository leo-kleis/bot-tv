import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { ApiError } from '@/api/client';
import { INSTALL_KEY, installQuery, type InstallState, type InstallStep } from '@/api/install';
import { sessionQuery } from '@/api/session';
import { ErrorState, LoadingState } from '@/components/view-states';
import { leaveTo } from '@/lib/leave';
import { ENTRY_PATHS } from '@/lib/paths';

import { CodeStep, DatabaseStep, MasterKeyStep, OwnerStep } from './before-account';
import { InstallLayout } from './install-layout';
import { MailStep } from './mail-step';
import { ChannelStep, SaveKeyStep, TwitchStep } from './with-account';

const NOT_FOUND = 404;
/** Lo que tarda el instalador en cerrarse y la app en abrir en su lugar. */
const SWITCH_POLL_MS = 700;

/** Lugar de cada paso en la lista de la izquierda. */
const POSITION: Record<InstallStep, number> = {
  code: 0,
  database: 1,
  master_key: 1,
  owner: 2,
  save_key: 3,
  twitch: 4,
  mail: 5,
  channel: 6,
  done: 6,
};

/** Los datos de los últimos pasos solo los entrega la app: el instalador ya se cerró. */
function isAnsweredByApp(state: InstallState | undefined): boolean {
  return state?.redirect_uri !== undefined;
}

/** De un servidor vacío a la app lista, paso a paso. */
export function InstallPage() {
  const queryClient = useQueryClient();
  // Con la cuenta creada, este servidor se cierra y abre la app: se le pregunta hasta que contesta.
  const [awaitsApp, setAwaitsApp] = useState(false);
  // Con la clave de la copia no se crea ninguna cuenta: al abrir la app, solo falta entrar.
  const [awaitsEntry, setAwaitsEntry] = useState(false);
  const { data, error, refetch } = useQuery({
    ...installQuery(),
    enabled: !awaitsEntry,
    refetchInterval: query =>
      awaitsApp && !isAnsweredByApp(query.state.data) ? SWITCH_POLL_MS : false,
  });
  const isSwitching = awaitsApp && !isAnsweredByApp(data);

  const entry = useQuery({
    ...sessionQuery(),
    enabled: awaitsEntry,
    refetchInterval: SWITCH_POLL_MS,
  });
  const canEnter = awaitsEntry && entry.isSuccess;
  useEffect(() => {
    if (canEnter) leaveTo(ENTRY_PATHS.signIn);
  }, [canEnter]);

  const isInstalled =
    data?.step === 'done' || (error instanceof ApiError && error.status === NOT_FOUND);
  useEffect(() => {
    if (isInstalled) leaveTo('/');
  }, [isInstalled]);

  function advance(next: InstallStep): void {
    if (next === 'done') setAwaitsEntry(true);
    else if (next === 'save_key') setAwaitsApp(true);
    else void queryClient.invalidateQueries({ queryKey: INSTALL_KEY });
  }

  const asksCode = data?.asks_code ?? false;

  if (isSwitching || awaitsEntry || isInstalled) {
    return (
      <InstallLayout position={POSITION.save_key} asksCode={asksCode}>
        <LoadingState>Abriendo la app...</LoadingState>
      </InstallLayout>
    );
  }
  if (!data) {
    return (
      <InstallLayout position={0} asksCode={asksCode}>
        {error ? (
          <ErrorState message={error.message} onRetry={() => void refetch()} />
        ) : (
          <LoadingState>Cargando...</LoadingState>
        )}
      </InstallLayout>
    );
  }

  return (
    <InstallLayout position={POSITION[data.step]} asksCode={asksCode}>
      {data.step === 'code' && <CodeStep state={data} onDone={advance} />}
      {data.step === 'database' && <DatabaseStep onDone={advance} />}
      {data.step === 'master_key' && <MasterKeyStep onDone={advance} />}
      {data.step === 'owner' && <OwnerStep onDone={advance} />}
      {data.step === 'save_key' && <SaveKeyStep onDone={advance} />}
      {data.step === 'twitch' && <TwitchStep state={data} onDone={advance} />}
      {data.step === 'mail' && <MailStep state={data} onDone={advance} />}
      {data.step === 'channel' && <ChannelStep state={data} onDone={advance} />}
    </InstallLayout>
  );
}
