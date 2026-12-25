import { useMutation } from '@tanstack/react-query';

import { moderateChannel, type VisitAction } from '@/api/channels';
import { notify } from '@/live';

const DONE: Record<VisitAction['type'], (name: string) => string> = {
  ban: name => `Baneaste a ${name}.`,
  purge: name => `Purgaste los mensajes de ${name}.`,
  delete: name => `Borraste un mensaje de ${name}.`,
};

/** Modera en el canal ajeno que está abierto, y dice cómo salió. */
export function useModerateVisit(channelId: string) {
  return useMutation({
    mutationFn: ({ action }: { action: VisitAction; name: string }) =>
      moderateChannel(channelId, action),
    onSuccess: (_result, { action, name }) => notify.moderation(DONE[action.type](name)),
    onError: error => notify.error(error.message),
  });
}
