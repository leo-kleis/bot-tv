import { CircleAlert, CircleCheck, Clock, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

type NoticeTone = 'error' | 'warning' | 'success';

const ICONS: Record<NoticeTone, LucideIcon> = {
  error: CircleAlert,
  warning: Clock,
  success: CircleCheck,
};

/** Qué pasó con lo que se acaba de hacer, junto a donde se hizo. */
export function Notice({ tone, children }: { tone: NoticeTone; children: ReactNode }) {
  const Icon = ICONS[tone];
  return (
    <Alert
      variant={tone === 'error' ? 'destructive' : 'default'}
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'px-3.5 py-2.5',
        tone === 'warning' && 'text-warning',
        tone === 'success' && 'text-success'
      )}
    >
      <Icon aria-hidden="true" />
      <AlertDescription className="text-body-sm text-foreground">{children}</AlertDescription>
    </Alert>
  );
}
