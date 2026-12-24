import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';

import { CHANNELS_KEY, channelsQuery, leaveChannel } from '@/api/channels';
import { DisplaySettings } from '@/components/display-settings';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/view-states';
import { notify, useLive } from '@/live';

import { ChannelFinder } from './channel-finder';
import { ChatBar, ChatSwitcher } from './chat-switcher';
import { VisitChat } from './visit-chat';

function LeaveButton() {
  const queryClient = useQueryClient();
  const leave = useMutation({
    mutationFn: leaveChannel,
    // Quién está en vivo, y cuándo se visitó, pudo cambiar.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHANNELS_KEY }),
    onError: error => notify.error(error.message),
  });
  return (
    <Button variant="toolbar" size="xs" blocked={leave.isPending} onClick={() => leave.mutate()}>
      <LogOut aria-hidden="true" />
      <span>
        Salir<span className="slim:sr-only"> del canal</span>
      </span>
    </Button>
  );
}

/** El chat de un canal ajeno: elegir uno, o el que está abierto. */
export function OtherChannelView() {
  const { state, visit } = useLive(live => live.visit);
  // Hasta que llega el historial no se sabe si hay uno abierto.
  const isKnown = useLive(live => live.historyLoaded || !live.initialLoad);
  const { data } = useQuery(channelsQuery());
  return (
    <div className="flex h-full min-w-0 appear-children flex-col">
      <ChatBar>
        {data?.used?.role === 'bot' ? <p>Chat de un canal</p> : <ChatSwitcher />}
        {visit && (
          <div className="flex shrink-0 gap-2">
            <LeaveButton />
            <DisplaySettings />
          </div>
        )}
      </ChatBar>
      {visit && (
        <VisitChat key={visit.channel_id} visit={visit} isReconnecting={state === 'reconnecting'} />
      )}
      {!visit && (
        <div className="min-h-0 flex-1">
          {isKnown ? <ChannelFinder /> : <LoadingState>Cargando...</LoadingState>}
        </div>
      )}
    </div>
  );
}
