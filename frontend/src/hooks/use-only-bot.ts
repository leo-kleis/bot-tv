import { useQuery } from '@tanstack/react-query';

import { accountsQuery } from '@/api/accounts';
import { useLive } from '@/live';

/** Solo está conectada la cuenta del bot: no hay un canal propio que mostrar. */
export function useOnlyBot(): boolean {
  const isStopped = useLive(state => state.bot.state === 'stopped');
  const { data } = useQuery({ ...accountsQuery(), enabled: isStopped });
  if (!isStopped || !data) return false;
  const connected = data.accounts.filter(account => account.user_id !== null);
  return connected.length === 1 && connected[0]?.role === 'bot';
}
