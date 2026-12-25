import type { Chatter } from '@/api/channels';
import { ConfirmDialog } from '@/components/confirm-dialog';
import type { Visit } from '@/hooks/use-moderated-visit';
import { useModerateVisit } from '@/hooks/use-moderate-visit';

/** Lo que se quiere hacer con alguien, y que hay que confirmar. */
export interface AskedAction {
  type: 'ban' | 'purge';
  person: Chatter;
}

interface VisitModerationProps {
  visit: Visit;
  /** null si no se está preguntando nada. */
  asked: AskedAction | null;
  onClose: () => void;
}

/** Pregunta antes de banear o purgar a alguien en el canal ajeno que está abierto. */
export function VisitModeration({ visit, asked, onClose }: VisitModerationProps) {
  const moderate = useModerateVisit(visit.channel_id);
  const name = asked?.person.display_name ?? '';

  function confirm(reason: string): void {
    if (!asked) return;
    const { type, person } = asked;
    const action =
      type === 'ban' ? { type, userId: person.user_id, reason } : { type, userId: person.user_id };
    moderate.mutate({ action, name: person.display_name }, { onSettled: onClose });
  }

  return (
    <>
      <ConfirmDialog
        open={asked?.type === 'ban'}
        title={`¿Banear a ${name}?`}
        description={`Perderá el acceso al chat de ${visit.display_name}.`}
        tone="danger"
        confirmLabel="Banear usuario"
        inputLabel="Razón del baneo (opcional)"
        pending={moderate.isPending}
        onConfirm={confirm}
        onCancel={onClose}
      />
      <ConfirmDialog
        open={asked?.type === 'purge'}
        title={`¿Purgar a ${name}?`}
        description={`Se limpiarán sus mensajes recientes en el chat de ${visit.display_name}.`}
        tone="warning"
        confirmLabel="Purgar mensajes"
        pending={moderate.isPending}
        onConfirm={confirm}
        onCancel={onClose}
      />
    </>
  );
}
