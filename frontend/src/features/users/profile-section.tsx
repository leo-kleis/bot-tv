import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface ProfileSectionProps {
  title: string;
  /** A la derecha del título: un botón, un estado. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Una tarjeta del perfil: un tema completo en sí mismo, con su título. */
export function ProfileSection({ title, aside, className, children }: ProfileSectionProps) {
  return (
    <section
      className={cn(
        'flex flex-col gap-3 rounded-lg border border-line-soft bg-secondary p-3.5 short:gap-2 short:p-2.5',
        className
      )}
    >
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h3 className="text-label text-muted-foreground">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Aviso de un fallo junto a la acción que falló. */
export function InlineError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-caption text-destructive">
      {children}
    </p>
  );
}
