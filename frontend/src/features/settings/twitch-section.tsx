import { useQuery, useQueryClient } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';

import { type AccountRole, ACCOUNTS_KEY, accountsQuery } from '@/api/accounts';
import { Section } from '@/components/section';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ErrorState, LoadingState } from '@/components/view-states';
import { useLive } from '@/live';

import { AccountRow } from './account-row';
import { ConnectionNotice } from './connection-notice';
import type { LoginResult } from '@/hooks/use-login-result';

const OFFLINE_REFRESH_MS = 5000;

/** Las cuentas, al día con lo que pasa en vivo. */
function useAccounts() {
  const queryClient = useQueryClient();
  const isConnected = useLive(state => state.connected);
  const live = useLive(state => state.bot);
  const query = useQuery({
    ...accountsQuery(),
    // Sin WebSocket nadie avisa los cambios: hay que preguntar.
    refetchInterval: current =>
      isConnected || current.state.data === undefined ? false : OFFLINE_REFRESH_MS,
  });
  const reported = query.data?.bot;
  const isLive = isConnected && live.state !== 'unknown';

  // El bot es quien descubre que una sesión venció: si cambió desde la última respuesta, las
  // cuentas también pueden haber cambiado.
  const isOutdated =
    isLive && (query.isError || (reported !== undefined && reported.state !== live.state));
  useEffect(() => {
    if (isOutdated) void queryClient.invalidateQueries({ queryKey: ACCOUNTS_KEY });
  }, [isOutdated, live.state, queryClient]);

  return { query, bot: isLive || !reported ? live : reported };
}

/** Las dos cuentas de Twitch y, si hace falta, por qué la app no escucha el canal. */
export function TwitchSection({ result }: { result: LoginResult | null }) {
  const { query, bot } = useAccounts();

  if (query.isPending) return <LoadingState>Cargando las cuentas...</LoadingState>;
  if (query.isError) {
    return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  }

  const { accounts, blocked_reason: blockedReason } = query.data;
  // Con el streamer basta: el botón del bot deja de destacarse cuando ya está conectado.
  const isConnected = (role: AccountRole) =>
    accounts.some(account => account.role === role && account.user_id !== null);
  const hasStreamer = isConnected('broadcaster');
  return (
    <Section title="Cuentas de Twitch">
      {blockedReason && (
        <Alert className="px-3.5 py-2.5 text-warning">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="text-body-sm text-soft-foreground">
            {blockedReason}
          </AlertDescription>
        </Alert>
      )}
      {result?.failure && !result.role && (
        <Alert variant="destructive" className="px-3.5 py-2.5">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="text-body-sm">{result.failure}</AlertDescription>
        </Alert>
      )}
      <ConnectionNotice bot={bot} hasStreamer={hasStreamer} hasBot={isConnected('bot')} />
      <ul>
        {accounts.map(account => (
          <AccountRow
            key={account.role}
            account={account}
            isOptional={account.role === 'bot' && hasStreamer}
            blocked={blockedReason !== null}
            failure={result?.role === account.role ? result.failure : null}
          />
        ))}
      </ul>
    </Section>
  );
}
