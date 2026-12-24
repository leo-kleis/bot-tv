import { useMutation, useQuery } from '@tanstack/react-query';
import { Power } from 'lucide-react';
import { useState } from 'react';

import { sessionQuery } from '@/api/session';
import { exitBot } from '@/api/system';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { cn } from '@/lib/utils';
import { type BotStatus, dispatch, notify, useLive } from '@/live';

type Tone = 'ok' | 'warn' | 'error';

const DOT_TONE: Record<Tone, string> = {
  ok: 'bg-success shadow-[0_0_8px_rgb(16_185_129/50%)]',
  warn: 'bg-warning shadow-[0_0_8px_rgb(245_158_11/50%)]',
  error: 'bg-destructive shadow-[0_0_8px_rgb(244_63_94/50%)]',
};
const TEXT_TONE: Record<Tone, string> = {
  ok: 'text-success',
  warn: 'text-warning',
  error: 'text-destructive',
};

interface Status {
  tone: Tone;
  label: string;
}

function serverStatus(connected: boolean, historyLoaded: boolean, exited: boolean): Status {
  if (exited) return { tone: 'error', label: 'Apagado' };
  if (!connected) return { tone: 'error', label: 'Desconectado' };
  if (!historyLoaded) return { tone: 'warn', label: 'Reconectando...' };
  return { tone: 'ok', label: 'Conectado' };
}

const BOT_STATUS: Record<BotStatus['state'], Status> = {
  unknown: { tone: 'warn', label: 'Consultando...' },
  starting: { tone: 'warn', label: 'Iniciando...' },
  running: { tone: 'ok', label: 'En marcha' },
  stopped: { tone: 'warn', label: 'Detenido' },
  failed: { tone: 'error', label: 'Con error' },
};

/** Sin servidor no se sabe nada del bot: se muestra desconectado. */
function botStatus(server: Status, state: BotStatus['state']): Status {
  return server.tone === 'ok' ? BOT_STATUS[state] : { tone: 'error', label: 'Desconectado' };
}

/** Quién entra y sale del chat lo escucha el bot: sin él, tampoco hay IRC. */
function ircStatus(bot: Status, ircConnected: boolean): Status {
  if (bot.tone !== 'ok') return { tone: 'error', label: 'Desconectado' };
  if (!ircConnected) return { tone: 'error', label: 'Reconectando...' };
  return { tone: 'ok', label: 'Conectado' };
}

function StatusRow({ name, status }: { name: string; status: Status }) {
  return (
    <div className="flex items-center gap-2.5 py-1.25 text-caption not-first:border-t not-first:border-line-soft short:py-0.75">
      <span aria-hidden="true" className={cn('size-1.75 rounded-full', DOT_TONE[status.tone])} />
      <span className="flex-1 text-soft-foreground">{name}</span>
      <span className={cn('text-micro font-semibold', TEXT_TONE[status.tone])}>{status.label}</span>
    </div>
  );
}

/** Punto de estado de la cabecera: detalle de las conexiones y apagado del bot. */
export function ConnectionStatus() {
  const [isOpen, setIsOpen] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const connected = useLive(state => state.connected);
  const historyLoaded = useLive(state => state.historyLoaded);
  const ircConnected = useLive(state => state.ircConnected);
  const exited = useLive(state => state.exited);
  const botState = useLive(state => state.bot.state);
  const isOwner = useQuery(sessionQuery()).data?.account?.is_owner ?? false;
  useBackToClose(isOpen, () => setIsOpen(false));

  const exit = useMutation({
    mutationFn: exitBot,
    onSuccess: () => dispatch({ type: 'bot/exited' }),
    onError: error => notify.error(error.message),
    onSettled: () => setIsConfirming(false),
  });

  const server = serverStatus(connected, historyLoaded, exited);
  const bot = botStatus(server, botState);
  const irc = ircStatus(bot, ircConnected);
  const isPartial = server.tone === 'ok' && (bot.tone !== 'ok' || irc.tone !== 'ok');
  const overall: Tone = isPartial ? 'warn' : server.tone;

  return (
    <>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <Tip label={isOpen ? null : 'Estado de conexiones'}>
          <PopoverTrigger
            aria-label="Estado de conexiones"
            className="-m-2.25 grid size-7 shrink-0 place-items-center rounded-full"
          >
            <span
              aria-hidden="true"
              className={cn('size-2.5 rounded-full short:size-2 slim:size-1.75', DOT_TONE[overall])}
            />
          </PopoverTrigger>
        </Tip>
        <PopoverContent
          align="start"
          sideOffset={8}
          collisionPadding={8}
          aria-label="Estado de conexiones"
          className="w-55 gap-0 px-4 py-3.5 short:w-48 short:px-3 short:py-2.5"
        >
          <div className="mb-2.5 text-label text-muted-foreground short:mb-1.5">Conexiones</div>
          <div>
            <StatusRow name="Servidor" status={server} />
            <StatusRow name="Bot" status={bot} />
            <StatusRow name="IRC" status={irc} />
          </div>
          {isOwner && (
            <Button
              variant="destructive"
              className="mt-2.5 min-h-8.5 w-full py-1 text-body-sm"
              disabled={exited}
              onClick={() => {
                setIsOpen(false);
                setIsConfirming(true);
              }}
            >
              <Power aria-hidden="true" />
              {exited ? 'Bot apagado' : 'Apagar bot'}
            </Button>
          )}
        </PopoverContent>
      </Popover>
      <ConfirmDialog
        open={isConfirming}
        title="¿Apagar bot?"
        description="Esto cerrará el proceso del bot de forma inmediata."
        tone="danger"
        confirmLabel="Apagar bot"
        pending={exit.isPending}
        onConfirm={() => exit.mutate()}
        onCancel={() => setIsConfirming(false)}
      />
    </>
  );
}
