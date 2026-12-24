import type { ComponentProps, ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

interface ActionButtonProps extends ComponentProps<typeof Button> {
  isPending: boolean;
  /** Qué está haciendo mientras se espera. */
  pendingLabel: string;
  icon?: ReactNode;
}

/** Botón ancho, que dice qué está haciendo mientras se espera. */
export function ActionButton({
  isPending,
  pendingLabel,
  icon,
  children,
  className,
  ...props
}: ActionButtonProps) {
  return (
    <Button className={cn('min-h-11 w-full', className)} blocked={isPending} {...props}>
      {isPending ? <Spinner aria-hidden="true" /> : icon}
      {isPending ? pendingLabel : children}
    </Button>
  );
}
