import { useMutation, useQuery } from '@tanstack/react-query';
import { ShieldQuestion } from 'lucide-react';
import type { ReactNode } from 'react';

import { channelsQuery, openChannel } from '@/api/channels';
import { ChannelList } from '@/components/channel-list';
import { Notice } from '@/components/notice';
import { Section } from '@/components/section';
import { EmptyState, ErrorState, LoadingState } from '@/components/view-states';
import { useModeratedVisit, type Visit } from '@/hooks/use-moderated-visit';
import { useLive } from '@/live';

/** Elegir uno de los canales donde se modera. Elegirlo lo abre en toda la app. */
function ModeratedChooser({ refused }: { refused: string | null }) {
  const channels = useQuery(channelsQuery());
  // Al abrirse, el canal llega por la conexión en vivo y reemplaza a esta pantalla.
  const open = useMutation({ mutationFn: openChannel });

  if (channels.isPending) return <LoadingState>Buscando dónde moderas...</LoadingState>;
  const problem = channels.error?.message ?? channels.data?.moderated_problem ?? null;
  const moderated = channels.data?.moderated ?? [];
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-7 phone:px-3.5 phone:py-5 short:py-4">
      <div className="mx-auto grid max-w-6xl appear-children gap-6 short:gap-4">
        {refused !== null && (
          <Notice tone="warning">No eres moderador en {refused}. Elige otro canal.</Notice>
        )}
        {open.error && <Notice tone="error">{open.error.message}</Notice>}
        {problem !== null ? (
          <ErrorState message={problem} onRetry={() => void channels.refetch()} />
        ) : moderated.length === 0 ? (
          <EmptyState icon={ShieldQuestion} className="min-h-40">
            Twitch dice que no moderas ningún canal.
          </EmptyState>
        ) : (
          <Section title="Donde moderas">
            <ChannelList
              channels={moderated}
              opening={open.isPending ? open.variables : null}
              onChoose={channel => open.mutate(channel.login)}
            />
          </Section>
        )}
      </div>
    </div>
  );
}

/** Lo que una vista muestra del otro canal. Sin uno abierto donde se modere, deja elegirlo. */
export function OtherChannelGate({ children }: { children: (visit: Visit) => ReactNode }) {
  const visit = useLive(state => state.visit.visit);
  const moderated = useModeratedVisit();
  // Hasta que llega el historial no se sabe si hay uno abierto.
  const isKnown = useLive(state => state.historyLoaded || !state.initialLoad);
  if (moderated) return children(moderated);
  if (!isKnown) return <LoadingState>Cargando...</LoadingState>;
  return <ModeratedChooser refused={visit?.display_name ?? null} />;
}
