import { useMutation } from '@tanstack/react-query';
import { Play, RotateCw, TriangleAlert } from 'lucide-react';

import { startBot } from '@/api/accounts';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { type BotStatus, notify } from '@/live';

interface ConnectionNoticeProps {
  bot: BotStatus;
  hasStreamer: boolean;
  hasBot: boolean;
}

/**
 * Solo aparece si la app no está escuchando el canal y las cuentas no lo explican: con todo en orden
 * basta con ver "Conectada", y sin cuentas, "Sin conectar".
 */
export function ConnectionNotice({ bot, hasStreamer, hasBot }: ConnectionNoticeProps) {
  const start = useMutation({
    mutationFn: startBot,
    onError: error => notify.error(error.message),
  });
  const hasFailed = bot.state === 'failed';
  if (!hasFailed && (bot.state !== 'stopped' || (!hasStreamer && !hasBot))) return null;

  return (
    <Alert
      variant={hasFailed ? 'destructive' : 'default'}
      className={hasFailed ? 'px-3.5 py-2.5' : 'px-3.5 py-2.5 text-warning'}
    >
      <TriangleAlert aria-hidden="true" />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <AlertDescription className="min-w-40 flex-1 text-body-sm text-foreground">
          {bot.message}
        </AlertDescription>
        {hasStreamer && (
          <Button
            variant="secondary"
            blocked={start.isPending}
            className="min-h-9 px-3.5 text-body-sm phone:min-h-11"
            onClick={() => start.mutate()}
          >
            {hasFailed ? <RotateCw aria-hidden="true" /> : <Play aria-hidden="true" />}
            {hasFailed ? 'Reintentar' : 'Iniciar'}
          </Button>
        )}
      </div>
    </Alert>
  );
}
