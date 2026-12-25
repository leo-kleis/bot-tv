import { useMutation } from '@tanstack/react-query';
import { BrushCleaning, Scissors } from 'lucide-react';
import { useState } from 'react';

import { clearChat } from '@/api/chat';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DisplaySettings } from '@/components/display-settings';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { ViewBar } from '@/components/view-bar';
import { useCreateClip } from '@/hooks/use-create-clip';
import { formatNumber } from '@/lib/format';
import { CHAT_PATHS } from '@/lib/paths';
import { notify, useLive } from '@/live';

function ClearChatButton() {
  const [isAsking, setIsAsking] = useState(false);
  const clear = useMutation({
    mutationFn: clearChat,
    onSuccess: () => notify.moderation('Sala de chat limpiada en Twitch.'),
    onError: error => notify.error(error.message || 'No se pudo limpiar la sala de chat.'),
    onSettled: () => setIsAsking(false),
  });
  return (
    <>
      <Tip label="Borrar los mensajes del chat de Twitch">
        <Button variant="toolbar" size="xs" onClick={() => setIsAsking(true)}>
          <BrushCleaning aria-hidden="true" />
          <span className="slim:sr-only">Limpiar chat</span>
        </Button>
      </Tip>
      <ConfirmDialog
        open={isAsking}
        tone="danger"
        title="¿Limpiar el chat?"
        description="Se borrarán los mensajes visibles en Twitch."
        confirmLabel="Limpiar chat"
        pending={clear.isPending}
        onConfirm={() => clear.mutate()}
        onCancel={() => setIsAsking(false)}
      />
    </>
  );
}

function ClipButton() {
  const { create, isCreating, isLive } = useCreateClip();
  return (
    <Tip label={isLive ? 'Crear clip (F6)' : 'El canal debe estar en vivo para crear un clip'}>
      <Button variant="toolbar" size="xs" blocked={!isLive || isCreating} onClick={() => create()}>
        {isCreating ? <Spinner aria-hidden="true" /> : <Scissors aria-hidden="true" />}
        <span className="slim:sr-only">Clip</span>
      </Button>
    </Tip>
  );
}

/** Cabecera del chat: cuántos mensajes hay y las acciones sobre el canal. */
export function ChatHeader() {
  const count = useLive(state => state.chatMessages.length);
  return (
    <ViewBar
      label="Qué chat ver"
      paths={CHAT_PATHS}
      info={
        // Si no cabe todo, se corta antes que el nombre del otro canal.
        <p className="shrink-9999 truncate font-normal whitespace-nowrap tabular-nums slim:sr-only">
          {formatNumber(count)} mensajes
        </p>
      }
    >
      <ClearChatButton />
      <ClipButton />
      <DisplaySettings showHideBots />
    </ViewBar>
  );
}
