import { useMutation } from '@tanstack/react-query';
import { Ban, BrushCleaning, UserCheck } from 'lucide-react';
import { useState } from 'react';

import { banUser, purgeUser, unbanUser, type UserDetail } from '@/api/users';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { RoleList } from '@/components/user-roles';
import { notify } from '@/live';
import { formatDate } from '@/lib/format';
import { getRoles } from '@/lib/roles';

import { InlineError, ProfileSection } from './profile-section';
import { type ProfileUser, userLabel } from './profile-user';
import { useApplyUserChange } from './use-profile-cache';

type Action = 'ban' | 'unban' | 'purge';

const ACTION_BUTTON = 'min-h-9 flex-[1_1_136px] text-caption';

interface ModerationSectionProps {
  user: ProfileUser;
  detail: UserDetail | undefined;
  /** El detalle (donde viene si está baneado) todavía no llegó. */
  isDetailPending: boolean;
}

function BanDetails({ detail }: { detail: UserDetail }) {
  const expires = !detail.ban_permanent && detail.ban_expires_at;
  if (!detail.ban_reason && !expires) return null;
  return (
    <dl className="flex flex-col gap-1.5 text-caption text-muted-foreground">
      {detail.ban_reason && (
        <div className="flex justify-between gap-3">
          <dt>Motivo:</dt>
          <dd className="text-right text-soft-foreground">{detail.ban_reason}</dd>
        </div>
      )}
      {expires && (
        <div className="flex justify-between gap-3">
          <dt>Expira:</dt>
          <dd className="text-right text-soft-foreground">{formatDate(expires)}</dd>
        </div>
      )}
    </dl>
  );
}

export function ModerationSection({ user, detail, isDetailPending }: ModerationSectionProps) {
  const label = userLabel(user);
  const applyChange = useApplyUserChange(user.username);
  const [pendingAction, setPendingAction] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isBanned = detail?.is_banned ?? false;

  // Falle o salga bien, la ventana se cierra al terminar; el fallo queda junto a los botones.
  const handlers = {
    onMutate: () => setError(null),
    onError: (failure: Error) => {
      setError(failure.message);
      notify.error(failure.message);
    },
    onSettled: () => setPendingAction(null),
  };

  const ban = useMutation({
    mutationFn: (reason: string) => banUser({ username: user.username, reason }),
    onSuccess: (_result, reason) => {
      applyChange({
        is_banned: true,
        ban_permanent: true,
        ban_reason: reason.trim() || null,
        ban_expires_at: null,
      });
      notify.moderation(`Usuario ${label} baneado de Twitch.`);
    },
    ...handlers,
  });
  const unban = useMutation({
    mutationFn: () => unbanUser(user.username),
    onSuccess: () => {
      applyChange({
        is_banned: false,
        ban_permanent: false,
        ban_reason: null,
        ban_expires_at: null,
      });
      notify.moderation(`Usuario ${label} desbaneado en Twitch.`);
    },
    ...handlers,
  });
  const purge = useMutation({
    mutationFn: () => purgeUser(user.username),
    onSuccess: () => notify.moderation(`Mensajes de ${label} purgados en Twitch.`),
    ...handlers,
  });

  const isBusy = ban.isPending || unban.isPending || purge.isPending;

  return (
    <ProfileSection
      title="Acciones de moderación"
      aside={isBanned && <RoleList roles={getRoles({ is_banned: true })} />}
    >
      {detail?.is_banned && <BanDetails detail={detail} />}
      <div className="flex min-w-0 flex-wrap gap-2.5">
        <Button
          variant="secondary"
          className={ACTION_BUTTON}
          disabled={isBusy}
          onClick={() => setPendingAction('purge')}
        >
          <BrushCleaning aria-hidden="true" className="text-warning" />
          Purgar mensajes
        </Button>
        {isBanned ? (
          <Button
            variant="ghost"
            className={`${ACTION_BUTTON} border-warning/40 bg-warning/15 text-warning not-disabled:hover:bg-warning/25 not-disabled:hover:text-warning`}
            disabled={isBusy}
            onClick={() => setPendingAction('unban')}
          >
            <UserCheck aria-hidden="true" />
            Desbanear usuario
          </Button>
        ) : (
          <Button
            variant="destructive"
            className={ACTION_BUTTON}
            disabled={isBusy || isDetailPending}
            onClick={() => setPendingAction('ban')}
          >
            <Ban aria-hidden="true" />
            Banear usuario
          </Button>
        )}
      </div>
      {error && <InlineError>{error}</InlineError>}

      <ConfirmDialog
        open={pendingAction === 'ban'}
        title={`¿Banear a ${label}?`}
        description="El usuario perderá el acceso al chat del canal de Twitch."
        tone="danger"
        confirmLabel="Banear usuario"
        inputLabel="Razón del baneo (opcional)"
        pending={ban.isPending}
        onConfirm={reason => ban.mutate(reason)}
        onCancel={() => setPendingAction(null)}
      />
      <ConfirmDialog
        open={pendingAction === 'purge'}
        title={`¿Purgar a ${label}?`}
        description="Se limpiarán sus mensajes recientes en el chat de Twitch."
        tone="warning"
        confirmLabel="Purgar mensajes"
        pending={purge.isPending}
        onConfirm={() => purge.mutate()}
        onCancel={() => setPendingAction(null)}
      />
      <ConfirmDialog
        open={pendingAction === 'unban'}
        title={`¿Desbanear a ${label}?`}
        description="El usuario recuperará el acceso para enviar mensajes en el chat de Twitch."
        tone="warning"
        confirmLabel="Desbanear usuario"
        pending={unban.isPending}
        onConfirm={() => unban.mutate()}
        onCancel={() => setPendingAction(null)}
      />
    </ProfileSection>
  );
}
