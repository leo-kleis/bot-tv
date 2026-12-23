import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { userMessagesQuery } from '@/api/users';
import { useDebouncedInput } from '@/hooks/use-debounced-input';

import { chronological } from './history-messages';

const SEARCH_DELAY_MS = 400;

/**
 * Historial de mensajes de una persona con sus filtros. Vive en el perfil y no en su pestaña:
 * el total sale de la primera página y se muestra desde el comienzo, y los filtros siguen ahí
 * cuando se cambia de pestaña.
 */
export function useUserHistory(username: string) {
  const search = useDebouncedInput(SEARCH_DELAY_MS);
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');

  const query = useInfiniteQuery(
    userMessagesQuery(username, { search: search.applied, since, until })
  );
  const messages = useMemo(() => chronological(query.data), [query.data]);

  return {
    search,
    since,
    until,
    setSince,
    setUntil,
    query,
    messages,
    total: query.data?.pages[0]?.total ?? 0,
    hasFilters: Boolean(search.input || since || until),
    clearFilters: () => {
      search.apply('');
      setSince('');
      setUntil('');
    },
  };
}

export type UserHistory = ReturnType<typeof useUserHistory>;
