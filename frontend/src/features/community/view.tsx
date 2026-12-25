import type { ReactNode } from 'react';

import { OtherChannelGate } from '@/components/other-channel';
import { ViewBar } from '@/components/view-bar';
import type { Visit } from '@/hooks/use-moderated-visit';
import { COMMUNITY_PATHS } from '@/lib/paths';

import { FollowerLists } from './follower-lists';
import { OtherSummary } from './other-summary';
import { Summary } from './summary';
import { UsersSection } from './users-section';
import { useUsersList } from './use-users-list';

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-w-0 flex-col">
      <ViewBar label="Qué comunidad ver" paths={COMMUNITY_PATHS} />
      {children}
    </div>
  );
}

/** El contenedor de las consultas `@container` de sus partes: filtros, estadísticas, paginación. */
function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="@container flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-6 [overflow-anchor:none] phone:px-4 phone:pt-4 phone:pb-10 short:px-4 short:pt-3 short:pb-6 slim:gap-4 slim:px-3 slim:pt-3 slim:pb-8">
      {children}
    </div>
  );
}

/** Comunidad del canal propio: el resumen de seguidores y la lista de usuarios. */
export function View() {
  const list = useUsersList();
  return (
    <Frame>
      <Panel>
        <div className="flex w-full min-w-0 flex-col gap-4 @min-[820px]:flex-row @min-[820px]:gap-6 short:flex-row short:gap-4">
          <Summary />
          <FollowerLists />
        </div>
        <UsersSection list={list} />
      </Panel>
    </Frame>
  );
}

function OtherCommunity({ visit }: { visit: Visit }) {
  const list = useUsersList(visit.channel_id);
  return (
    <Panel>
      <OtherSummary totals={list.query.data?.totals} />
      <UsersSection list={list} visit={visit} />
    </Panel>
  );
}

/** La del canal ajeno que está abierto, si se modera ahí. */
export function OtherView() {
  return (
    <Frame>
      <OtherChannelGate>
        {/* Al cambiar de canal parte de cero: nadie del anterior queda bajo el nombre del nuevo. */}
        {visit => <OtherCommunity key={visit.channel_id} visit={visit} />}
      </OtherChannelGate>
    </Frame>
  );
}
