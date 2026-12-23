import { useMutation } from '@tanstack/react-query';
import { BrushCleaning, Scissors } from 'lucide-react';
import { useState } from 'react';

import { clearChat } from '@/api/chat';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DisplaySettings } from '@/components/display-settings';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useCreateClip } from '@/hooks/use-create-clip';
import { formatNumber } from '@/lib/format';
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
          Limpiar chat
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
        Clip
      </Button>
    </Tip>
  );
}

/** Cabecera del chat: cuántos mensajes hay y las acciones sobre el canal. */
export function ChatHeader() {
  const count = useLive(state => state.chatMessages.length);
  return (
    <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line-soft bg-panel px-5 text-label text-muted-foreground short:h-8 short:px-4 slim:px-3">
      {/* En pantallas angostas la pestaña activa ya nombra la vista: el espacio es de las acciones. */}
      <p className="flex min-w-0 items-center gap-2 whitespace-nowrap slim:sr-only">
        <span aria-hidden="true">Chat</span>
        <span className="font-normal tabular-nums">{formatNumber(count)} mensajes</span>
      </p>
      <div className="ml-auto flex shrink-0 gap-2">
        <ClearChatButton />
        <ClipButton />
        <DisplaySettings showHideBots />
      </div>
    </div>
  );
}
