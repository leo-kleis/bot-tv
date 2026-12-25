import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eraser, Search, Star } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';

import {
  CHANNELS_KEY,
  channelsQuery,
  clearRecentChannels,
  openChannel,
  type OtherChannel,
  visitedPicture,
} from '@/api/channels';
import { Notice } from '@/components/notice';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { UserAvatar } from '@/components/user-avatar';
import { ViewLink } from '@/components/view-link';
import { ErrorState, LoadingState } from '@/components/view-states';
import { formatDate, formatNumber } from '@/lib/format';
import { SETTINGS_PATHS } from '@/lib/paths';
import { notify } from '@/live';

import { FavoriteButton } from './favorite-button';
import { VisitRoleLabel } from './visit-role';

/** El nombre del canal, aunque se pegue su dirección completa. */
function readName(text: string): string {
  return (
    text
      .trim()
      .replace(/^(https?:\/\/)?((www|m)\.)?twitch\.tv\//i, '')
      .split(/[/?#]/)[0] ?? ''
  );
}

function ChannelRow({
  channel,
  isOpening,
  isBlocked,
  onOpen,
  onUnfavorite,
}: {
  channel: OtherChannel;
  isOpening: boolean;
  isBlocked: boolean;
  onOpen: () => void;
  onUnfavorite?: () => void;
}) {
  return (
    <li className="flex min-w-0 items-center rounded-lg transition-colors hover:bg-secondary">
      <button
        type="button"
        aria-disabled={isBlocked}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-left"
        onClick={() => !isBlocked && onOpen()}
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
              <span className="text-success">En vivo · {formatNumber(channel.viewers)} viendo</span>
            )}
          </span>
        </span>
        {isOpening ? (
          <Spinner aria-label="Abriendo" className="size-4.5 text-ring" />
        ) : (
          <VisitRoleLabel role={channel.role} />
        )}
      </button>
      <FavoriteButton
        channelId={channel.channel_id}
        name={channel.display_name}
        className="mr-1.5"
        onRemoved={onUnfavorite}
      />
    </li>
  );
}

function ClearRecentButton({ onCleared }: { onCleared: () => void }) {
  const queryClient = useQueryClient();
  const clear = useMutation({
    mutationFn: clearRecentChannels,
    onSuccess: async () => {
      // La sección desaparece, y con ella este botón.
      onCleared();
      await queryClient.invalidateQueries({ queryKey: CHANNELS_KEY });
    },
    onError: error => notify.error(error.message),
  });
  return (
    <Button variant="toolbar" size="xs" blocked={clear.isPending} onClick={() => clear.mutate()}>
      <Eraser aria-hidden="true" />
      Limpiar lista
    </Button>
  );
}

/** En pantallas anchas, varios canales por línea. */
function ChannelList({
  channels,
  opening,
  onOpen,
  onUnfavorite,
}: {
  channels: readonly OtherChannel[];
  /** El que se está abriendo: mientras tanto no se abre otro. */
  opening: string | null;
  onOpen: (login: string) => void;
  onUnfavorite?: () => void;
}) {
  return (
    <ul className="-mx-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))] gap-x-4">
      {channels.map(channel => (
        <ChannelRow
          key={channel.channel_id}
          channel={channel}
          isOpening={opening === channel.login}
          isBlocked={opening !== null}
          onOpen={() => onOpen(channel.login)}
          onUnfavorite={onUnfavorite}
        />
      ))}
    </ul>
  );
}

/** Buscar un canal, o volver a uno conocido. */
export function ChannelFinder() {
  const [text, setText] = useState('');
  const channels = useQuery(channelsQuery());
  // Al abrirse, el canal llega por la conexión en vivo y reemplaza a esta pantalla.
  const open = useMutation({ mutationFn: openChannel });
  const name = readName(text);
  const favoritesRef = useRef<HTMLHeadingElement>(null);

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (name && !open.isPending) open.mutate(name);
  }

  if (channels.isPending) return <LoadingState>Buscando tus canales...</LoadingState>;
  if (channels.isError) {
    return (
      <div className="p-5">
        <ErrorState message={channels.error.message} onRetry={() => void channels.refetch()} />
      </div>
    );
  }
  const { used, favorites, moderated, recent } = channels.data;
  const focusFavorites = () => favoritesRef.current?.focus();
  const list = {
    opening: open.isPending ? open.variables : null,
    onOpen: (login: string) => open.mutate(login),
  };
  return (
    <div className="h-full overflow-y-auto px-5 py-7 phone:px-3.5 phone:py-5 short:py-4">
      <div className="mx-auto grid max-w-6xl appear-children gap-6 short:gap-4">
        {used === null && (
          <Notice tone="warning">
            Conecta tu cuenta de Twitch para abrir otro canal.{' '}
            <ViewLink to={SETTINGS_PATHS.twitch} className="underline">
              Ir a Configuración
            </ViewLink>
          </Notice>
        )}
        {used?.role === 'bot' && (
          <p className="text-body-sm text-soft-foreground">
            Estás con la cuenta <strong>{used.username}</strong>. Para ver tu propio canal, conecta
            la de Streamer en{' '}
            <ViewLink to={SETTINGS_PATHS.twitch} className="text-highlight underline">
              Configuración
            </ViewLink>
            .
          </p>
        )}
        <form className="grid w-full max-w-xl gap-3" onSubmit={submit}>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Nombre del canal"
                placeholder="Nombre del canal"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="pl-10.5"
                value={text}
                onChange={event => setText(event.target.value)}
              />
            </div>
            <Button
              type="submit"
              className="min-h-11"
              blocked={!name || used === null || open.isPending}
            >
              {open.isPending && open.variables === name && <Spinner aria-hidden="true" />}
              Abrir
            </Button>
          </div>
          {open.error && <Notice tone="error">{open.error.message}</Notice>}
        </form>
        <div>
          {used !== null && (
            <Section title="Favoritos" headingRef={favoritesRef}>
              {favorites.length > 0 ? (
                <ChannelList {...list} channels={favorites} onUnfavorite={focusFavorites} />
              ) : (
                <p className="flex items-center gap-2 text-body-sm text-muted-foreground">
                  <Star aria-hidden="true" className="size-4 shrink-0" />
                  Sin favoritos. Agrégalos con la estrella de cada canal.
                </p>
              )}
            </Section>
          )}
          {moderated.length > 0 && (
            <Section title="Donde moderas">
              <ChannelList {...list} channels={moderated} />
            </Section>
          )}
          {recent.length > 0 && (
            <Section
              title="Últimos visitados"
              extra={<ClearRecentButton onCleared={focusFavorites} />}
            >
              <ChannelList {...list} channels={recent} />
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
