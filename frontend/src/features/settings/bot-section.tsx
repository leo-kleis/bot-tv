import { useMutation } from '@tanstack/react-query';
import { CircleCheck, CirclePause, CircleX, type LucideIcon, Play, RotateCw } from 'lucide-react';

import { startBot } from '@/api/accounts';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { type BotStatus, notify, useLive } from '@/live';

import { Section } from './section';

const STATES: Record<
  Exclude<BotStatus['state'], 'unknown' | 'starting'>,
  { icon: LucideIcon; label: string; tone: string }
> = {
  running: { icon: CircleCheck, label: 'En marcha', tone: 'text-success' },
  stopped: { icon: CirclePause, label: 'Detenido', tone: 'text-muted-foreground' },
  failed: { icon: CircleX, label: 'Con error', tone: 'text-destructive' },
};

function StateLabel({ state }: { state: BotStatus['state'] }) {
  if (state === 'unknown' || state === 'starting') {
    return (
      <span className="flex items-center gap-2 text-body font-semibold text-soft-foreground">
        <Spinner role="presentation" aria-hidden="true" className="size-4 text-ring" />
        {state === 'starting' ? 'Iniciando' : 'Consultando'}
      </span>
    );
  }
  const { icon: Icon, label, tone } = STATES[state];
  return (
    <span className={cn('flex items-center gap-2 text-body font-semibold', tone)}>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {label}
    </span>
  );
}

/** En qué está el bot y, si no está en marcha, por qué y cómo ponerlo. */
export function BotSection({ hasAccounts }: { hasAccounts: boolean }) {
  const { state, message } = useLive(live => live.bot);
  const start = useMutation({
    mutationFn: startBot,
    onError: error => notify.error(error.message),
  });
  // Sin las dos cuentas no hay nada que iniciar: el motivo dice cuál falta.
  const canStart = state === 'failed' || (state === 'stopped' && hasAccounts);

  return (
    <Section title="Estado del bot">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="status" className="grid min-w-40 flex-1 gap-0.5">
          <StateLabel state={state} />
          {message && <p className="text-body-sm text-soft-foreground">{message}</p>}
        </div>
        {canStart && (
          <Button
            variant="secondary"
            blocked={start.isPending}
            className="min-h-9 px-3.5 text-body-sm phone:min-h-11 phone:w-full"
            onClick={() => start.mutate()}
          >
            {state === 'failed' ? <RotateCw aria-hidden="true" /> : <Play aria-hidden="true" />}
            {state === 'failed' ? 'Reintentar' : 'Iniciar bot'}
          </Button>
        )}
      </div>
    </Section>
  );
}
