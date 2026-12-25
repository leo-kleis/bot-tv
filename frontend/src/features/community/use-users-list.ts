import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { USERS_PAGE_SIZE, usersQuery } from '@/api/users';
import { useDebouncedInput } from '@/hooks/use-debounced-input';

import { DEFAULT_FILTERS, type ListFilters, toQueryFilters } from './community-filters';

const NAME_DELAY_MS = 1000;

/**
 * Filtros, orden y página de la lista de usuarios, con la consulta que los usa. Con `channelId`, la
 * del canal ajeno que está abierto.
 */
export function useUsersList(channelId?: string) {
  const name = useDebouncedInput(NAME_DELAY_MS);
  const [filters, setFilters] = useState<ListFilters>(DEFAULT_FILTERS);
  const queryFilters = toQueryFilters(name.applied, filters);

  // La página pertenece a los filtros con que se eligió: si cambian, se vuelve a la primera.
  const filterKey = JSON.stringify(queryFilters);
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  if (pageState.key !== filterKey) setPageState({ key: filterKey, page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;

  // Mientras llega la página siguiente se sigue viendo la anterior.
  const query = useQuery({
    ...usersQuery(queryFilters, page, channelId),
    placeholderData: keepPreviousData,
  });
  const total = query.data?.total ?? 0;

  return {
    name,
    filters,
    setFilters,
    page,
    setPage: (next: number) => setPageState({ key: filterKey, page: next }),
    query,
    total,
    totalPages: Math.ceil(total / USERS_PAGE_SIZE),
    clear: () => {
      name.apply('');
      setFilters(DEFAULT_FILTERS);
    },
  };
}

export type UsersList = ReturnType<typeof useUsersList>;
