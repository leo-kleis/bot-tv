import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { type UseMutationResult, useQuery } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';

import { sessionQuery } from '@/api/session';
import { ActionButton } from '@/components/action-button';

/** Ofrece crear una llave al dar de alta la cuenta; no aparece donde no se puede. */
export function AddPasskeyButton({ passkey }: { passkey: UseMutationResult<void, Error, void> }) {
  const canUse = useQuery(sessionQuery()).data?.can_use_passkey ?? false;
  if (!canUse || !browserSupportsWebAuthn()) return null;
  return (
    <ActionButton
      variant="secondary"
      isPending={passkey.isPending}
      pendingLabel="Esperando la llave..."
      icon={<KeyRound aria-hidden="true" className="size-4.5" />}
      onClick={() => passkey.mutate()}
    >
      Agregar llave de acceso
    </ActionButton>
  );
}
