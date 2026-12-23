import { Eye, Settings, SquarePen, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { Tip } from '@/components/tip';
import { ViewLink } from '@/components/view-link';
import { useScreen } from '@/hooks/use-screen';
import { formatClock, formatNumber } from '@/lib/format';
import { PATHS } from '@/lib/paths';
import { setUsersPanelOpen, useUsersPanel } from '@/lib/users-panel';
import { cn } from '@/lib/utils';
import { changeView } from '@/lib/view-change';
import { type ChannelUsers, useLive } from '@/live';

import { ConnectionStatus } from './connection-status';

const BADGE =
  'flex shrink-0 items-center gap-1.5 rounded-lg border bg-secondary/80 px-3 py-1.5 text-body-sm font-semibold text-soft-foreground select-none slim:gap-1 slim:px-2 slim:py-1 slim:text-micro short:px-2 short:py-1 short:text-micro [&_svg]:size-3.75 [&_svg]:text-highlight slim:[&_svg]:size-3.25 short:[&_svg]:size-3.25';

/** Personas presentes en el chat, sin contar al dueño ni a los bots. */
function countPeople(users: ChannelUsers): number {
  let count = 0;
  for (const user of users.values()) {
    if (user.present && !user.is_bot && user.role !== 'Broadcaster' && user.role !== 'Bot') {
      count += 1;
    }
  }
  return count;
}

/** Tiempo en vivo. Va aparte para que cada segundo se redibuje solo este texto. */
function Uptime({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = (now - new Date(startedAt).getTime()) / 1000;
  return (
    <span className="font-semibold text-soft-foreground tabular-nums">
      ({formatClock(seconds)})
    </span>
  );
}

function StreamInfo({ onEdit }: { onEdit: () => void }) {
  const { online, broadcasterName, title, category, startedAt } = useLive(state => state.stream);
  return (
    <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-0.5 short:flex-row short:items-center short:justify-start short:gap-2">
      <div className="flex max-w-full min-w-0 items-center gap-1.5 short:shrink-0">
        <span className="truncate text-body font-bold short:text-body-sm slim:text-[12.5px]">
          {broadcasterName}
        </span>
        {online ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-micro font-extrabold tracking-wide text-success">
            <span aria-hidden="true">●</span> LIVE {startedAt && <Uptime startedAt={startedAt} />}
          </span>
        ) : (
          <span className="shrink-0 text-micro font-semibold text-muted-foreground">offline</span>
        )}
      </div>
      <Tip label="Editar título o categoría">
        <button
          type="button"
          aria-label="Editar información del stream"
          className="group/meta inline-flex min-h-6 max-w-full min-w-0 items-center gap-1.5 rounded-sm border border-transparent px-1.5 py-0.5 text-left text-[11.5px] outline-offset-1 transition-colors hover:border-line-soft hover:bg-foreground/6"
          onClick={onEdit}
        >
          {category && (
            <span className="max-w-[clamp(80px,15vw,140px)] shrink-0 truncate rounded-sm border border-line-soft bg-accent px-1.5 text-micro font-semibold text-highlight short:max-w-full short:px-1 slim:max-w-full slim:px-1">
              {category}
            </span>
          )}
          <span className={cn('min-w-0 truncate text-muted-foreground', !title && 'italic')}>
            {title || 'Editar título / categoría'}
          </span>
          <SquarePen
            aria-hidden="true"
            className="size-3 shrink-0 text-muted-foreground group-hover/meta:text-highlight"
          />
        </button>
      </Tip>
    </div>
  );
}

/** Personas en el chat. Abre su lista, salvo en escritorio con Chat a la vista: ahí ya se ve. */
function PeopleBadge() {
  const count = useLive(state => countPeople(state.ircUsers));
  const isPanelOpen = useUsersPanel(state => state.isOpen);
  const isDesktop = useScreen() === 'desktop';
  const isChat = useLocation().pathname === PATHS.chat;
  const navigate = useNavigate();

  if (isDesktop && isChat) {
    return (
      <Tip label="Usuarios en el chat">
        <div className={BADGE}>
          <Users aria-hidden="true" />
          <span className="sr-only">Usuarios en el chat: </span>
          {formatNumber(count)}
        </div>
      </Tip>
    );
  }
  return (
    <Tip label="Ver usuarios en el chat">
      <button
        type="button"
        aria-label={`Ver usuarios en el chat: ${formatNumber(count)}`}
        className={cn(
          BADGE,
          'transition-[color,background-color,border-color,transform] hover:border-ring hover:bg-accent hover:text-foreground active:scale-95',
          isPanelOpen && 'border-ring bg-ring/15 text-highlight'
        )}
        onClick={() => {
          if (!isChat) changeView(() => void navigate(PATHS.chat));
          if (!isDesktop) setUsersPanelOpen(true);
        }}
      >
        <Users aria-hidden="true" />
        {formatNumber(count)}
      </button>
    </Tip>
  );
}

function ViewersBadge() {
  const count = useLive(state => (state.stream.online ? state.stream.viewerCount : null));
  if (count === null) return null;
  return (
    <Tip label="Espectadores en vivo">
      <div className={BADGE}>
        <Eye aria-hidden="true" />
        <span className="sr-only">Espectadores en vivo: </span>
        {formatNumber(count)}
      </div>
    </Tip>
  );
}

/** Configuración vive aquí y no en las pestañas: se usa al empezar y cuando algo falla. */
function SettingsLink() {
  const isOpen = useLocation().pathname === PATHS.settings;
  const needsAttention = useLive(
    state => state.bot.state === 'stopped' || state.bot.state === 'failed'
  );
  return (
    <Tip label="Configuración">
      <ViewLink
        to={PATHS.settings}
        aria-label={needsAttention ? 'Configuración, el bot necesita atención' : 'Configuración'}
        aria-current={isOpen ? 'page' : undefined}
        className={cn(
          'relative grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors duration-(--duration-slow) hover:bg-accent hover:text-foreground slim:-mr-1.5',
          isOpen && 'bg-ring/15 text-highlight'
        )}
      >
        <Settings aria-hidden="true" className="size-5 short:size-4.5" />
        {needsAttention && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 size-2.25 rounded-full border-2 border-panel bg-warning"
          />
        )}
      </ViewLink>
    </Tip>
  );
}

/** Cabecera, igual en todas las vistas: conexiones, directo y personas. */
export function Header({ onEditStream }: { onEditStream: () => void }) {
  return (
    <header className="z-20 flex items-center gap-3 border-b bg-panel/96 px-4 [grid-area:header] short:gap-2 slim:gap-2 slim:px-3">
      <ConnectionStatus />
      <StreamInfo onEdit={onEditStream} />
      <ViewersBadge />
      <PeopleBadge />
      <SettingsLink />
    </header>
  );
}
