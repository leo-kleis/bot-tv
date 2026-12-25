import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eraser, Search, Star } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';

import {
  CHANNELS_KEY,
  channelsQuery,
  clearRecentChannels,
  openChannel,
  type OtherChannel,
} from '@/api/channels';
import { ChannelList } from '@/components/channel-list';
import { Notice } from '@/components/notice';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { ViewLink } from '@/components/view-link';
import { ErrorState, LoadingState } from '@/components/view-states';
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

/** Canales que se abren con un toque, con el rol en cada uno y su estrella. */
function OpenList({
  channels,
  opening,
  onOpen,
  onUnfavorite,
}: {
  channels: readonly OtherChannel[];
  opening: string | null;
  onOpen: (login: string) => void;
  onUnfavorite?: () => void;
}) {
  return (
    <ChannelList
      channels={channels}
      opening={opening}
      onChoose={channel => onOpen(channel.login)}
      renderInfo={channel => <VisitRoleLabel role={channel.role} />}
      renderAction={channel => (
        <FavoriteButton
          channelId={channel.channel_id}
          name={channel.display_name}
          className="mr-1.5"
          onRemoved={onUnfavorite}
        />
      )}
    />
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
                <OpenList {...list} channels={favorites} onUnfavorite={focusFavorites} />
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
              <OpenList {...list} channels={moderated} />
            </Section>
          )}
          {recent.length > 0 && (
            <Section
              title="Últimos visitados"
              extra={<ClearRecentButton onCleared={focusFavorites} />}
            >
              <OpenList {...list} channels={recent} />
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
