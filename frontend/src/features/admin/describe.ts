import type { AdminAccount } from '@/api/admin';
import { formatDate } from '@/lib/format';

export function describeLastSeen(account: AdminAccount): string {
  if (account.is_online) return 'Ahora';
  return account.last_seen_at ? formatDate(account.last_seen_at) : 'Nunca';
}
