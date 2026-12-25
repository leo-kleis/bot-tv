import { useMutation, useQuery } from '@tanstack/react-query';

import { channelsQuery, openChannel, visitedPicture } from '@/api/channels';
import { chatAccountsQuery } from '@/api/chat';
import { useModeratedVisit } from '@/hooks/use-moderated-visit';
import { dispatch, notify, useLive } from '@/live';

/**
 * Por qué canal se pregunta: el propio, o uno donde se modera. Solo se puede preguntar por el que
 * está abierto, así que elegir otro lo abre, como en el resto de la app.
 */
export function useAgentChannel() {
  const { data: accounts } = useQuery(chatAccountsQuery());
  const { data: channels } = useQuery(channelsQuery());
  const visit = useModeratedVisit();
  const chosenId = useLive(state => state.agentChannelId);
  const open = useMutation({
    mutationFn: openChannel,
    onError: error => notify.error(error.message),
  });

  const own = accounts?.find(account => account.type === 'broadcaster');
  const chosen = visit && visit.channel_id === chosenId ? visit : null;
  const closed = (channels?.moderated ?? []).filter(
    channel => channel.channel_id !== visit?.channel_id
  );
  const ownId = own?.user_id ?? '';

  return {
    /** null es el propio. */
    chosen,
    isOpening: open.isPending,
    userId: chosen?.channel_id ?? own?.user_id,
    picture: chosen ? visitedPicture(chosen.channel_id) : null,
    name: chosen?.display_name ?? own?.username ?? '',
    value: chosen?.channel_id ?? ownId,
    options: [
      { value: ownId, label: `${own?.username ?? 'Tu canal'} (tu canal)` },
      ...(visit ? [{ value: visit.channel_id, label: visit.display_name }] : []),
      ...closed.map(channel => ({
        value: channel.channel_id,
        label: `Abrir ${channel.display_name}`,
      })),
    ],
    choose: (channelId: string): void => {
      const toOpen = closed.find(channel => channel.channel_id === channelId);
      if (toOpen) {
        open.mutate(toOpen.login, {
          onSuccess: () => dispatch({ type: 'agent/channel', channelId }),
        });
      } else {
        dispatch({ type: 'agent/channel', channelId: channelId === ownId ? null : channelId });
      }
    },
  };
}
