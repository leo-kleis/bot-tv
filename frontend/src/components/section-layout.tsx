import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { cn } from '@/lib/utils';

export interface SectionLink {
  path: string;
  name: string;
  icon: LucideIcon | ((props: { className?: string }) => ReactNode);
  /** Cuántas cosas esperan ahí. */
  count?: number;
}

/** Vista por secciones, una a la vez: la lista a la izquierda, y en el teléfono arriba. */
export function SectionLayout({
  label,
  sections,
  current,
  isWide = false,
  children,
}: {
  label: string;
  sections: readonly SectionLink[];
  current: string;
  /** Para una tabla. Lo que se lee va angosto. */
  isWide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[212px_minmax(0,1fr)] phone:grid-cols-1 phone:grid-rows-[auto_minmax(0,1fr)] short:grid-cols-[150px_minmax(0,1fr)]">
      <nav
        aria-label={label}
        className="flex flex-col gap-1 border-r border-line-soft bg-panel p-3 phone:flex-row phone:flex-wrap phone:border-r-0 phone:border-b phone:p-2 short:gap-0 short:p-2"
      >
        {sections.map(({ path, name, icon: Icon, count = 0 }) => (
          <Link
            key={path}
            to={path}
            replace
            aria-current={path === current ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-body-sm font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground phone:gap-1.5 phone:px-2.5 phone:py-2.5 short:py-1.5',
              path === current && 'bg-ring/15 text-highlight hover:bg-ring/15 hover:text-highlight'
            )}
          >
            <Icon className="size-4.5 shrink-0 phone:hidden" />
            {name}
            {count > 0 && (
              <span className="ml-auto rounded-label bg-warning/15 px-1.5 text-caption text-warning tabular-nums phone:ml-0">
                {count}
                <span className="sr-only"> por revisar</span>
              </span>
            )}
          </Link>
        ))}
      </nav>
      <div className="min-h-0 overflow-y-auto">
        <div
          key={current}
          className={cn(
            'mx-auto appear-children px-8 py-7 [--appear-from:1] phone:px-4 phone:py-5 short:px-5 short:py-4 slim:px-3',
            isWide ? 'max-w-280' : 'max-w-180'
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
