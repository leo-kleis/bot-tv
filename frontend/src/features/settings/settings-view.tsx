import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Settings, TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router';

import { ACCOUNTS_KEY, accountsQuery, type TwitchAccount } from '@/api/accounts';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ErrorState, LoadingState } from '@/components/view-states';
import { PATHS } from '@/lib/paths';
import { notify, useLive } from '@/live';

import { AccountRow } from './account-row';
import { AppSection } from './app-section';
import { BotSection } from './bot-section';
import { type LoginResult, ROLE_LABELS, useLoginResult } from './login-result';
import { Section } from './section';

const OFFLINE_REFRESH_MS = 5000;

function needsAttention(account: TwitchAccount): boolean {
  return account.user_id === null || account.is_expired || account.missing_scopes.length > 0;
}

/** Al volver de Twitch: avisa si salió bien y deja la dirección sin el resultado. */
function useAnnounceLogin(result: LoginResult | null): void {
  const navigate = useNavigate();
  useEffect(() => {
    if (!result) return;
    if (!result.failure && result.role) {
      notify.success(`Cuenta ${ROLE_LABELS[result.role]} conectada.`);
    }
    void navigate(PATHS.settings, { replace: true });
  }, [result, navigate]);
}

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

function SettingsContent({ result }: { result: LoginResult | null }) {
  const { query, bot } = useAccounts();

  if (query.isPending) return <LoadingState>Cargando las cuentas...</LoadingState>;
  if (query.isError) {
    return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  }

  const { accounts, redirect_uri: redirectUri, blocked_reason: blockedReason } = query.data;
  const next = accounts.find(needsAttention);
  return (
    <>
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
        <ul>
          {accounts.map(account => (
            <AccountRow
              key={account.role}
              account={account}
              isNext={account === next}
              blocked={blockedReason !== null}
              failure={result?.role === account.role ? result.failure : null}
            />
          ))}
        </ul>
      </Section>
      <BotSection bot={bot} hasAccounts={accounts.every(account => account.user_id !== null)} />
      <AppSection redirectUri={redirectUri} />
    </>
  );
}

/** Cuentas de Twitch, estado del bot y datos de la aplicación. */
export function SettingsView() {
  const result = useLoginResult();
  useAnnounceLogin(result);

  return (
    <div className="flex h-full flex-col">
      {/* El título de la vista ya lo da el marco (h1); esto es para quien ve la pantalla. */}
      <p
        aria-hidden="true"
        className="flex min-h-10 shrink-0 appear-0 items-center gap-2 border-b border-line-soft bg-panel px-4 py-2.5 text-h4 font-bold short:min-h-8 short:px-3 short:py-1.5"
      >
        <Settings className="size-4.5 shrink-0" />
        Configuración
      </p>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto h-full max-w-180 appear-children px-5 py-6 [--appear-from:1] phone:px-4 phone:py-4 short:px-4 short:py-3 slim:px-3">
          <SettingsContent result={result} />
        </div>
      </div>
    </div>
  );
}
