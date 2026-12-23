import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { syncFollowers } from '@/api/users';

/** Cuánto se queda a la vista el aviso de que la sincronización terminó. */
const RESULT_VISIBLE_MS = 5000;

export interface SyncResult {
  ok: boolean;
  message: string;
}

/** "Sincronizar ahora": pide la sincronización y guarda su resultado para mostrarlo. */
export function useFollowerSync() {
  const queryClient = useQueryClient();
  const [result, setResult] = useState<SyncResult | null>(null);

  const sync = useMutation({
    mutationFn: syncFollowers,
    onMutate: () => setResult(null),
    onSuccess: () => {
      setResult({ ok: true, message: 'Sincronización completada.' });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: error => setResult({ ok: false, message: error.message }),
  });

  // Un fallo se queda hasta el próximo intento; el éxito se retira solo.
  useEffect(() => {
    if (!result?.ok) return;
    const timer = setTimeout(() => setResult(null), RESULT_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [result]);

  return { start: () => sync.mutate(), isSyncing: sync.isPending, result };
}
