import { useQuery } from '@tanstack/react-query';

import { channelsQuery } from '@/api/channels';
import { useLive, type VisitState } from '@/live';

export type Visit = NonNullable<VisitState['visit']>;

/** El canal ajeno que está abierto, si la cuenta lo modera. */
export function useModeratedVisit(): Visit | null {
  const visit = useLive(state => state.visit.visit);
  const { data } = useQuery(channelsQuery());
  if (!visit) return null;
  // El rol con que se entró puede tardar en saberse: la lista de Twitch también lo dice.
  const isModerator =
    visit.role === 'moderator' ||
    (data?.moderated.some(channel => channel.channel_id === visit.channel_id) ?? false);
  return isModerator ? visit : null;
}
