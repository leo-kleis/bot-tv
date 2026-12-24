import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { addPasskey, PASSKEYS_KEY, passkeysQuery } from '@/api/passkeys';
import { sessionQuery } from '@/api/session';
import { useKeysHere } from '@/lib/storage';

/** Agregar una llave de acceso desde este equipo, si se puede y si todavía no tiene una. */
export function useAddPasskey() {
  const queryClient = useQueryClient();
  const canUse =
    (useQuery(sessionQuery()).data?.can_use_passkey ?? false) && browserSupportsWebAuthn();
  const { data: passkeys } = useQuery(passkeysQuery());
  const [keysHere] = useKeysHere();
  const isHere = passkeys?.some(passkey => keysHere.includes(passkey.credential_id)) ?? false;
  const add = useMutation({
    mutationFn: addPasskey,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PASSKEYS_KEY }),
  });
  return {
    add,
    /** La dirección y el navegador permiten usar llaves. */
    canUse,
    /** Este equipo ya tiene una de esta cuenta. */
    isHere,
    // Hasta saber qué llaves hay, no se ofrece otra.
    canAdd: canUse && passkeys !== undefined && !isHere,
  };
}
