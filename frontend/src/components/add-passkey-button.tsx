import { KeyRound } from 'lucide-react';

import { ActionButton } from '@/components/action-button';
import type { useAddPasskey } from '@/hooks/use-add-passkey';
import { useRescueFocus } from '@/hooks/use-rescue-focus';

/** Ofrece crear una llave al dar de alta la cuenta; no aparece si no se puede o ya hay una. */
export function AddPasskeyButton({ passkey }: { passkey: ReturnType<typeof useAddPasskey> }) {
  const { add, canAdd } = passkey;
  useRescueFocus(canAdd, () => document.querySelector('h1'));
  if (!canAdd) return null;
  return (
    <ActionButton
      variant="secondary"
      isPending={add.isPending}
      pendingLabel="Esperando la llave..."
      icon={<KeyRound aria-hidden="true" className="size-4.5" />}
      onClick={() => add.mutate()}
    >
      Agregar llave de acceso
    </ActionButton>
  );
}
