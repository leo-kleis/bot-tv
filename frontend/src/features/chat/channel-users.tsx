import { TriangleAlert } from 'lucide-react';
import { memo } from 'react';

import { Tip } from '@/components/tip';
import { formatTime, readableColor } from '@/lib/format';
import { getChatRoles } from '@/lib/roles';
import { setUsersPanelOpen, useUsersPanel } from '@/lib/users-panel';
import { type ChannelUser, type ChannelUsers, useLive } from '@/live';

import { PeoplePanel, PersonButton } from './people-panel';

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
    <PersonButton
      name={name}
      color={color}
      userId={user.user_id}
      roles={roles}
      details={details}
      extra={<span className="shrink-0 font-mono opacity-85">{formatTime(user.timestamp)}</span>}
      isGone={!user.present}
      onClick={() => onOpenProfile(user)}
    />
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

/** Quién está en el chat del canal propio. */
export function ChannelUsersPanel({
  onOpenProfile,
}: {
  onOpenProfile: (user: ChannelUser) => void;
}) {
  const isOpen = useUsersPanel(state => state.isOpen);
  return (
    <PeoplePanel
      isOpen={isOpen}
      onClose={() => setUsersPanelOpen(false)}
      titleExtra={<DisconnectedIcon />}
    >
      <PeopleList onOpenProfile={onOpenProfile} />
    </PeoplePanel>
  );
}
