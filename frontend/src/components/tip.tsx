import type { ReactElement } from 'react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface TipProps {
  /** Texto del tooltip; sin texto, el control se muestra igual pero sin tooltip. */
  label: string | null | undefined;
  /** El control que lo muestra al apuntarlo o enfocarlo. */
  children: ReactElement<{ 'aria-label'?: string }>;
}

/**
 * Tooltip de un control. Nunca es la única fuente: el control lleva su propio nombre. Para explicar
 * por qué un botón no se puede usar, el botón va con `blocked`, no con `disabled`.
 */
export function Tip({ label, children }: TipProps) {
  if (!label) return children;
  // Si el texto ya es el nombre del control, describirlo otra vez lo haría leer dos veces.
  const isName = children.props['aria-label'] === label;
  return (
    <Tooltip>
      <TooltipTrigger asChild {...(isName && { 'aria-describedby': undefined })}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom" collisionPadding={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
