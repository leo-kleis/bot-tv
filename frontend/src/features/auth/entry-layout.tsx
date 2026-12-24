import { Bot, ChartLine, type LucideIcon, MessagesSquare, Tv, Users } from 'lucide-react';
import { Link, Outlet } from 'react-router';

import { Brand } from '@/components/brand';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LINK } from '@/lib/link';
import { ENTRY_PATHS } from '@/lib/paths';
import { cn } from '@/lib/utils';

import { EntryHelp } from './entry-help';

const VIEWS: readonly (readonly [LucideIcon, string])[] = [
  [MessagesSquare, 'Chat'],
  [Tv, 'Stream'],
  [ChartLine, 'Analíticas'],
  [Users, 'Comunidad'],
  [Bot, 'Agente'],
];

function Links({ className }: { className?: string }) {
  return (
    <p className={cn('flex gap-4 text-caption', className)}>
      <EntryHelp />
      <Link to={ENTRY_PATHS.privacy} className={LINK}>
        Privacidad
      </Link>
    </p>
  );
}

/** Las pantallas de quien todavía no entra: la marca a un lado y lo que hay que hacer al otro. */
export function EntryLayout() {
  return (
    <TooltipProvider>
      <div className="h-dvh overflow-y-auto">
        <div className="grid min-h-full grid-cols-[minmax(0,5fr)_minmax(0,7fr)] phone:grid-cols-1 phone:grid-rows-[auto_1fr] short:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]">
          <header className="sticky top-0 flex h-dvh flex-col justify-between gap-10 border-r border-line-soft bg-panel p-10 phone:static phone:h-auto phone:border-r-0 phone:border-b phone:px-5 phone:py-4 short:p-5">
            <div className="phone:hidden short:hidden">
              <Brand isLarge />
            </div>
            <div className="hidden phone:block short:block">
              <Brand />
            </div>
            <ul className="grid gap-5 phone:hidden short:hidden">
              {VIEWS.map(([Icon, name]) => (
                <li key={name} className="flex items-center gap-3.5 text-h4 text-muted-foreground">
                  <Icon aria-hidden="true" className="size-5.5 text-ring" />
                  {name}
                </li>
              ))}
            </ul>
            <Links className="phone:hidden short:hidden" />
          </header>
          <main className="grid place-items-center px-5 py-10 phone:items-start phone:py-8 short:py-5">
            <div className="grid w-full max-w-95 gap-7">
              <Outlet />
              <Links className="hidden justify-center phone:flex short:flex" />
            </div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
