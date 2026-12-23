import { TriangleAlert } from 'lucide-react';
import { memo } from 'react';

import { Drawer } from '@/components/drawer';
import { Tip } from '@/components/tip';
import { UserAvatar } from '@/components/user-avatar';
import { RoleIcons } from '@/components/user-roles';
import { useScreen } from '@/hooks/use-screen';
import { formatTime, readableColor } from '@/lib/format';
import { getChatRoles } from '@/lib/roles';
import { setUsersPanelOpen, useUsersPanel } from '@/lib/users-panel';
import { cn } from '@/lib/utils';
import { type ChannelUser, type ChannelUsers, useLive } from '@/live';

/** `role` trae la fecha desde que la persona sigue el canal (DD/MM/AA), si lo sigue. */
const FOLLOW_DATE = /^\d{2}\/\d{2}\/\d{2}$/;

/** Sin el dueño ni los bots. Primero quienes están, por llegada; después quienes se fueron. */
function listPeople(users: ChannelUsers): ChannelUser[] {
  const people = [...users.values()].filter(
    user => user.role !== 'Broadcaster' && user.role !== 'Bot' && !user.is_bot
  );
  const present = people
    .filter(user => user.present)
    .sort((a, b) => (a.joinedAt ?? a.timestamp).localeCompare(b.joinedAt ?? b.timestamp));
  const gone = people
    .filter(user => !user.present)
    .sort((a, b) => (b.partedAt ?? b.timestamp).localeCompare(a.partedAt ?? a.timestamp));
  return [...present, ...gone];
}

const PersonRow = memo(function PersonRow({
  user,
  onOpenProfile,
}: {
  user: ChannelUser;
  onOpenProfile: (user: ChannelUser) => void;
}) {
  const name = user.display_name || user.username;
  const color = readableColor(user.color_rgb);
  const roles = getChatRoles(user);
  const details = [user.nickname, FOLLOW_DATE.test(user.role) && `Sigue desde ${user.role}`]
    .filter(Boolean)
    .join(' · ');

  return (
    <button
      type="button"
      aria-label={[`Ver perfil de ${name}`, ...roles.map(role => role.label)].join(', ')}
      // `content-visibility`: pueden ser cientos y solo se dibujan los que se ven.
      className={cn(
        'mb-1 flex w-full min-w-0 items-center gap-2.5 rounded-sm px-2.5 py-2 text-left -outline-offset-2 transition-[background-color,opacity] [contain-intrinsic-size:auto_54px] [content-visibility:auto] hover:bg-secondary focus-visible:bg-secondary short:mb-0.5 short:px-2 short:py-1',
        !user.present && 'opacity-45 grayscale-35 hover:opacity-75 focus-visible:opacity-75'
      )}
      onClick={() => onOpenProfile(user)}
    >
      <UserAvatar userId={user.user_id} name={name} color={color} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <RoleIcons roles={roles} />
          <span className="min-w-0 flex-1 truncate text-body-sm font-semibold" style={{ color }}>
            {name}
          </span>
        </span>
        <span className="flex min-w-0 items-center justify-between gap-1.5 text-micro text-muted-foreground">
          <span className="min-w-0 flex-1 truncate">{details}</span>
          <span className="shrink-0 font-mono opacity-85">{formatTime(user.timestamp)}</span>
        </span>
      </span>
    </button>
  );
});

function PeopleList({ onOpenProfile }: { onOpenProfile: (user: ChannelUser) => void }) {
  const users = useLive(state => state.ircUsers);
  const isConnected = useLive(state => state.ircConnected);
  const people = listPeople(users);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2.5 short:px-1.5 short:py-1">
      {!isConnected && (
        <div className="m-3 flex flex-col items-center gap-1 rounded-sm border border-destructive/20 bg-destructive/6 px-2 py-3 text-center">
          <TriangleAlert aria-hidden="true" className="mb-0.5 size-5 text-destructive" />
          <p className="text-label text-destructive">IRC desconectado</p>
          <p className="text-micro text-muted-foreground">
            Intentando reconectar automáticamente...
          </p>
        </div>
      )}
      {isConnected && people.length === 0 && (
        <p className="px-2.5 py-4 text-center text-micro text-muted-foreground">Vacío</p>
      )}
      {people.map(user => (
        <PersonRow key={user.user_id ?? user.username} user={user} onOpenProfile={onOpenProfile} />
      ))}
    </div>
  );
}

function DisconnectedIcon() {
  const isConnected = useLive(state => state.ircConnected);
  if (isConnected) return null;
  return (
    <Tip label="IRC desconectado, reintentando">
      <span className="inline-flex text-destructive">
        <TriangleAlert aria-hidden="true" className="size-3.5" />
        <span className="sr-only">IRC desconectado, reintentando</span>
      </span>
    </Tip>
  );
}

const TITLE = 'En canal';

/** Quién está en el chat: fija junto a los mensajes en escritorio, y un panel en lo demás. */
export function ChannelUsersPanel({
  onOpenProfile,
}: {
  onOpenProfile: (user: ChannelUser) => void;
}) {
  const isOpen = useUsersPanel(state => state.isOpen);
  const isDesktop = useScreen() === 'desktop';

  if (isDesktop) {
    return (
      <aside
        aria-labelledby="en-canal"
        className="flex h-full w-67.5 shrink-0 appear-3 flex-col border-l bg-popover"
      >
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-line-soft px-4">
          <h2 id="en-canal" className="text-label text-muted-foreground">
            {TITLE}
          </h2>
          <DisconnectedIcon />
        </div>
        <PeopleList onOpenProfile={onOpenProfile} />
      </aside>
    );
  }
  return (
    <Drawer
      open={isOpen}
      onClose={() => setUsersPanelOpen(false)}
      size="narrow"
      title={TITLE}
      titleExtra={<DisconnectedIcon />}
      closeLabel="Cerrar panel de usuarios"
    >
      <PeopleList onOpenProfile={onOpenProfile} />
    </Drawer>
  );
}
