import { useQueryClient } from '@tanstack/react-query';

import { type UserDetail, userDetailQuery } from '@/api/users';

/** Prefijo de las consultas de la lista de la comunidad (`usersQuery`). */
const USERS_LIST_KEY = ['users'];

/**
 * Después de un cambio que salió bien: deja al día el detalle en caché y marca vieja la lista de
 * la comunidad, para que esté correcta cuando se cierre el perfil.
 */
export function useApplyUserChange(username: string): (changes: Partial<UserDetail>) => void {
  const queryClient = useQueryClient();
  return changes => {
    const detailKey = userDetailQuery(username).queryKey;
    if (queryClient.getQueryData(detailKey)) {
      queryClient.setQueryData(detailKey, previous =>
        previous ? { ...previous, ...changes } : previous
      );
    } else {
      // El detalle no llegó (falló la carga): se pide de nuevo para que refleje el cambio.
      void queryClient.invalidateQueries({ queryKey: detailKey });
    }
    void queryClient.invalidateQueries({ queryKey: USERS_LIST_KEY });
  };
}
