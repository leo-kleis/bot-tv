import type { UseQueryResult } from '@tanstack/react-query';

import type { UserDetail } from '@/api/users';
import { ErrorState } from '@/components/view-states';
import { Spinner } from '@/components/ui/spinner';
import { formatCompact } from '@/lib/format';

import { FollowStatus } from './follow-status';
import { NicknameEditor } from './nickname-editor';
import { ProfileSection } from './profile-section';
import type { ProfileUser } from './profile-user';

interface InfoTabProps {
  user: ProfileUser;
  detail: UseQueryResult<UserDetail>;
  /** Mensajes registrados, que llegan con la primera página del historial. */
  totalMessages: number;
}

export function InfoTab({ user, detail, totalMessages }: InfoTabProps) {
  return (
    <>
      <NicknameEditor user={user} detail={detail.data} />
      <ProfileSection title="Estado en el canal">
        {detail.data ? (
          <FollowStatus user={detail.data} />
        ) : detail.isError ? (
          <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />
        ) : (
          <p role="status" className="flex items-center gap-2 text-caption text-muted-foreground">
            <Spinner role="presentation" aria-hidden="true" className="size-3.5" />
            Cargando...
          </p>
        )}
        <p className="flex justify-between gap-3 text-caption text-muted-foreground">
          <span>Total mensajes registrados:</span>
          <strong className="font-bold text-highlight tabular-nums">
            {formatCompact(totalMessages)}
          </strong>
        </p>
      </ProfileSection>
    </>
  );
}
