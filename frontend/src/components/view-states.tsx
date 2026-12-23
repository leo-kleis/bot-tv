import type { LucideIcon } from 'lucide-react';
import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyMedia } from '@/components/ui/empty';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

/** No hay nada que mostrar: un icono y qué falta. */
export function EmptyState({
  icon: Icon,
  children,
  className,
}: {
  icon: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Empty className={cn('h-full', className)}>
      <EmptyMedia className="mb-0 text-muted-foreground opacity-60">
        <Icon aria-hidden="true" className="size-10 stroke-[1.5] short:size-7" />
      </EmptyMedia>
      <EmptyDescription className="text-body-sm">{children}</EmptyDescription>
    </Empty>
  );
}

/** Contenido en camino: `children` dice qué se está cargando. */
export function LoadingState({ children, className }: { children: string; className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        'flex h-full flex-col items-center justify-center gap-2.5 p-6 text-body-sm text-muted-foreground',
        className
      )}
    >
      <Spinner role="presentation" aria-hidden="true" className="size-5 text-ring" />
      {children}
    </div>
  );
}

/** Un fallo dentro de una vista, con la forma de intentarlo de nuevo. */
export function ErrorState({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <Alert variant="destructive" className={cn('flex flex-wrap items-center gap-2.5', className)}>
      <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
      <AlertDescription className="min-w-0 flex-1 text-body-sm">{message}</AlertDescription>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </Alert>
  );
}
