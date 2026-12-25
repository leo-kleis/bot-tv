import { Users } from 'lucide-react';
import { useState } from 'react';

import type { Chatter } from '@/api/channels';
import type { ChannelUser } from '@/api/users';
import { UserProfileDrawer, VisitPerson } from '@/features/users';
import type { Visit } from '@/hooks/use-moderated-visit';
import { formatNumber } from '@/lib/format';

import { withSort } from './community-filters';
import { FilterBar } from './filter-bar';
import { Pagination } from './pagination';
import { Section } from './section';
import type { UsersList } from './use-users-list';
import { UsersTable } from './users-table';

function toChatter(user: ChannelUser | null): Chatter | null {
  if (!user?.user_id) return null;
  return {
    user_id: user.user_id,
    username: user.username,
    display_name: user.display_name || user.username,
  };
}

interface UsersSectionProps {
  list: UsersList;
  /** El canal ajeno al que pertenecen; sin esto, son del propio. */
  visit?: Visit;
}

/** Todas las personas que han pasado por el canal, con filtros, orden y páginas. */
export function UsersSection({ list, visit }: UsersSectionProps) {
  const [profileUser, setProfileUser] = useState<ChannelUser | null>(null);
  const { query } = list;
  const closeProfile = () => setProfileUser(null);

  return (
    <Section
      icon={Users}
      title="Usuarios y seguidores"
      className="border-t border-line-soft pt-6 [--appear-from:3] short:pt-4"
      aside={
        query.data &&
        list.total > 0 && (
          <span className="shrink-0 text-caption text-muted-foreground">
            <strong className="font-bold text-highlight tabular-nums">
              {formatNumber(list.total)}
            </strong>{' '}
            usuarios
          </span>
        )
      }
    >
      <div className="mb-2">
        <FilterBar list={list} isOther={visit !== undefined} />
      </div>
      <div className="mt-2">
        <UsersTable
          users={query.data?.users}
          filters={list.filters}
          isPending={query.isPending}
          isRefreshing={query.isPlaceholderData}
          error={query.error}
          hasPagination={list.totalPages > 1}
          onSort={field => list.setFilters(previous => withSort(previous, field))}
          onRetry={() => void query.refetch()}
          onOpenProfile={setProfileUser}
          isOther={visit !== undefined}
        />
        <Pagination
          page={list.page}
          totalPages={list.totalPages}
          totalUsers={list.total}
          shownUsers={query.data?.users.length ?? 0}
          onPageChange={list.setPage}
        />
      </div>
      {visit ? (
        <VisitPerson
          person={toChatter(profileUser)}
          visit={visit}
          canModerate
          onClose={closeProfile}
        />
      ) : (
        <UserProfileDrawer user={profileUser} onClose={closeProfile} />
      )}
    </Section>
  );
}
