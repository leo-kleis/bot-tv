import { useLocation } from 'react-router';

import { ViewLink } from '@/components/view-link';
import { CHAT_PATHS } from '@/lib/paths';
import { cn } from '@/lib/utils';

const CHATS = [
  { path: CHAT_PATHS.own, name: 'Mi canal' },
  { path: CHAT_PATHS.other, name: 'Otro canal' },
] as const;

/** Pasa del chat propio al de otro canal. */
export function ChatSwitcher() {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Qué chat ver" className="flex shrink-0 gap-1 rounded-lg bg-well p-0.75">
      {CHATS.map(({ path, name }) => (
        <ViewLink
          key={path}
          to={path}
          aria-current={path === pathname ? 'page' : undefined}
          className={cn(
            'rounded-sm px-3 py-1 text-caption font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground phone:py-1.5 short:py-0.5 slim:px-2.5',
            path === pathname && 'bg-secondary text-highlight hover:text-highlight'
          )}
        >
          {name}
        </ViewLink>
      ))}
    </nav>
  );
}

/** La franja de arriba de los dos chats. */
export function ChatBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line-soft bg-panel px-4 text-label text-muted-foreground short:h-9 short:px-3 slim:px-2.5">
      {children}
    </div>
  );
}
