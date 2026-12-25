import type { ReactNode } from 'react';

import { type OtherChannel, visitedPicture } from '@/api/channels';
import { Spinner } from '@/components/ui/spinner';
import { UserAvatar } from '@/components/user-avatar';
import { formatDate, formatNumber } from '@/lib/format';

/** Lo que una fila muestra de un canal. */
type ListedChannel = Pick<
  OtherChannel,
  'channel_id' | 'login' | 'display_name' | 'viewers' | 'last_visited_at'
>;

interface ChannelListProps<T> {
  channels: readonly T[];
  /** Lo que hace tocar un canal. */
  onChoose: (channel: T) => void;
  /** Usuario del que se está abriendo: mientras tanto no se elige otro. */
  opening?: string | null;
  /** A la derecha del nombre, dentro del mismo botón: el rol. */
  renderInfo?: (channel: T) => ReactNode;
  /** Al final de la fila, fuera del botón: otro botón, como la estrella. */
  renderAction?: (channel: T) => ReactNode;
}

/** Canales con su foto y si están en vivo. En pantallas anchas, varios por línea. */
export function ChannelList<T extends ListedChannel>({
  channels,
  onChoose,
  opening = null,
  renderInfo,
  renderAction,
}: ChannelListProps<T>) {
  const isBlocked = opening !== null;
  return (
    <ul className="-mx-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))] gap-x-4">
      {channels.map(channel => (
        <li
          key={channel.channel_id}
          className="flex min-w-0 items-center rounded-lg transition-colors hover:bg-secondary"
        >
          <button
            type="button"
            aria-disabled={isBlocked}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-left"
            onClick={() => !isBlocked && onChoose(channel)}
          >
            <UserAvatar
              userId={channel.channel_id}
              picture={visitedPicture(channel.channel_id)}
              name={channel.display_name}
              color="var(--highlight)"
              className="size-10 phone:size-10 short:size-9"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body font-semibold">{channel.display_name}</span>
              <span className="block text-body-sm text-muted-foreground">
                {channel.viewers === null ? (
                  channel.last_visited_at && `Visitado el ${formatDate(channel.last_visited_at)}`
                ) : (
                  <span className="text-success">
                    En vivo · {formatNumber(channel.viewers)} viendo
                  </span>
                )}
              </span>
            </span>
            {opening === channel.login ? (
              <Spinner aria-label="Abriendo" className="size-4.5 text-ring" />
            ) : (
              renderInfo?.(channel)
            )}
          </button>
          {renderAction?.(channel)}
        </li>
      ))}
    </ul>
  );
}
