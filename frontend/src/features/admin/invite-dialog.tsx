import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';

import { invite } from '@/api/admin';
import { ActionButton } from '@/components/action-button';
import { EmailField } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { ReturnAddress } from '@/components/outside-pieces';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { isAllowedEmail } from '@/lib/email';
import { focusFirstField } from '@/lib/focus';

function InviteForm() {
  const [email, setEmail] = useState('');
  const create = useMutation({ mutationFn: invite });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!create.isPending) create.mutate(email);
  }

  if (create.data) {
    return (
      <div className="grid gap-3">
        <Notice tone="success">Le enviamos el enlace a {create.data.email}.</Notice>
        <p className="text-body-sm text-soft-foreground">
          También puedes dárselo tú. Solo sirve con ese correo.
        </p>
        <ReturnAddress address={create.data.url} />
      </div>
    );
  }
  return (
    <form className="grid gap-4" onSubmit={submit}>
      {create.error && <Notice tone="error">{create.error.message}</Notice>}
      <EmailField
        label="Correo de la persona"
        autoComplete="off"
        value={email}
        onChange={event => setEmail(event.target.value)}
      />
      <ActionButton
        type="submit"
        isPending={create.isPending}
        pendingLabel="Creando..."
        blocked={!isAllowedEmail(email)}
      >
        Crear invitación
      </ActionButton>
    </form>
  );
}

export function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  useBackToClose(open, onClose);
  return (
    <Dialog open={open} onOpenChange={isOpen => !isOpen && onClose()}>
      <DialogContent onOpenAutoFocus={focusFirstField}>
        <DialogHeader className="shrink-0">
          <DialogTitle>Invitar</DialogTitle>
          <DialogDescription>El enlace sirve una vez y vence en 48 horas.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 phone:p-3.5 short:p-3.5">
          <InviteForm />
        </div>
      </DialogContent>
    </Dialog>
  );
}
