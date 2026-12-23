import type { UserDetail } from '@/api/users';

import { ModerationSection } from './moderation-section';
import type { ProfileUser } from './profile-user';
import { RolesSection } from './roles-section';
import type { useRoleEditor } from './use-role-editor';

interface RolesTabProps {
  user: ProfileUser;
  detail: UserDetail | undefined;
  isDetailPending: boolean;
  editor: ReturnType<typeof useRoleEditor>;
}

export function RolesTab({ user, detail, isDetailPending, editor }: RolesTabProps) {
  return (
    <>
      <RolesSection
        roles={editor.roles}
        isSyncing={editor.isSyncing}
        isSaving={editor.isSaving}
        error={editor.error}
        onChange={editor.setRole}
        onSave={editor.save}
      />
      <ModerationSection user={user} detail={detail} isDetailPending={isDetailPending} />
    </>
  );
}
