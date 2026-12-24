import { type ComponentProps, type ReactNode, useId } from 'react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

interface ActionButtonProps extends ComponentProps<typeof Button> {
  isPending: boolean;
  /** Qué está haciendo mientras se espera. */
  pendingLabel: string;
  /** Qué falta para poder usarlo. Mientras falte algo, no se puede. */
  missing?: string | null;
  icon?: ReactNode;
}

/** Botón ancho, que dice qué está haciendo mientras se espera. */
export function ActionButton({
  isPending,
  pendingLabel,
  icon,
  missing = null,
  blocked = false,
  children,
  className,
  ...props
}: ActionButtonProps) {
  const id = useId();
  return (
    <>
      <Button
        className={cn('min-h-11 w-full', className)}
        blocked={isPending || blocked || missing !== null}
        aria-describedby={missing === null ? undefined : id}
        {...props}
      >
        {isPending ? <Spinner aria-hidden="true" /> : icon}
        {isPending ? pendingLabel : children}
      </Button>
      {missing !== null && (
        <p id={id} className="-mt-1 text-center text-caption text-muted-foreground">
          {missing}
        </p>
      )}
    </>
  );
}
