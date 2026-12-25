import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';

import { CHANNELS_KEY, channelsQuery, setFavorite } from '@/api/channels';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { notify } from '@/live';

/** Agrega un canal a los favoritos, o lo quita. */
export function FavoriteButton({
  channelId,
  name,
  className,
  onRemoved,
}: {
  channelId: string;
  name: string;
  className?: string;
  /** Al quitarlo puede desaparecer la fila, y con ella el foco. */
  onRemoved?: () => void;
}) {
  const queryClient = useQueryClient();
  const { data } = useQuery(channelsQuery());
  const change = useMutation({
    mutationFn: setFavorite,
    onSuccess: async (_result, { isFavorite }) => {
      if (!isFavorite) onRemoved?.();
      // Hasta que llega la lista nueva, la estrella muestra lo pedido.
      await queryClient.invalidateQueries({ queryKey: CHANNELS_KEY });
    },
    onError: error => notify.error(error.message),
  });
  const saved = data?.favorites.some(channel => channel.channel_id === channelId) ?? false;
  const isFavorite = change.isPending ? change.variables.isFavorite : saved;
  const label = isFavorite ? `Quitar ${name} de favoritos` : `Agregar ${name} a favoritos`;
  return (
    <Tip label={isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        blocked={change.isPending}
        className={cn('shrink-0 phone:size-11', className)}
        onClick={() => change.mutate({ channelId, isFavorite: !isFavorite })}
      >
        <Star
          aria-hidden="true"
          className={isFavorite ? 'fill-warning text-warning' : 'text-muted-foreground'}
        />
      </Button>
    </Tip>
  );
}
