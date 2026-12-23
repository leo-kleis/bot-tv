import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface SectionProps {
  icon: LucideIcon;
  title: string;
  /** Color del título cuando lleva significado: verde para nuevos, rojo para perdidos. */
  titleClassName?: string;
  /** A la derecha del título. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Una sección plana de la vista: título con icono, contenido y una línea al pie. */
export function Section({
  icon: Icon,
  title,
  titleClassName,
  aside,
  className,
  children,
}: SectionProps) {
  return (
    <section
      className={cn(
        'mb-3 appear-children border-b border-border pb-6 last:mb-0 last:border-b-0 last:pb-0 short:mb-2 short:pb-4 slim:mb-2 slim:pb-4',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2.5">
        <h2
          className={cn(
            'flex min-w-0 items-center gap-2.5 py-2 text-body-lg font-semibold text-soft-foreground',
            titleClassName
          )}
        >
          <Icon aria-hidden="true" className="size-4 shrink-0 text-highlight" />
          {title}
        </h2>
        {aside}
      </div>
      <div className="flex flex-col gap-4 pt-3 short:gap-2.5 slim:gap-3">{children}</div>
    </section>
  );
}
