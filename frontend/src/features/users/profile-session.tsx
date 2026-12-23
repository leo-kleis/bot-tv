import { useQuery } from '@tanstack/react-query';
import { MessagesSquare, ShieldHalf, UserCog } from 'lucide-react';
import { useState } from 'react';

import { userDetailQuery } from '@/api/users';
import { Drawer } from '@/components/drawer';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatCompact } from '@/lib/format';
import { getRoles } from '@/lib/roles';
import { cn } from '@/lib/utils';

import { HistoryTab } from './history-tab';
import { InfoTab } from './info-tab';
import { ProfileMeta, TwitchLink } from './profile-header';
import { type ProfileUser, userLabel } from './profile-user';
import { RolesTab } from './roles-tab';
import { useRoleEditor } from './use-role-editor';
import { useUserHistory } from './use-history';

type ProfileTab = 'info' | 'roles' | 'history';

function isProfileTab(value: string): value is ProfileTab {
  return value === 'info' || value === 'roles' || value === 'history';
}

const SCROLL_PANEL =
  'flex min-h-0 flex-col gap-4 overflow-y-auto p-4 short:gap-2 short:px-3 short:py-2';

interface ProfileSessionProps {
  user: ProfileUser;
  open: boolean;
  onClose: () => void;
}

/**
 * Un perfil abierto. Lo que se ve y se edita aquí (pestaña, filtros, roles sin guardar) empieza de
 * cero cada vez que `UserProfileDrawer` le cambia la `key`.
 */
export function ProfileSession({ user, open, onClose }: ProfileSessionProps) {
  const [tab, setTab] = useState<ProfileTab>('info');
  const detail = useQuery(userDetailQuery(user.username));
  const history = useUserHistory(user.username);
  const editor = useRoleEditor(user, detail.data);

  function changeTab(next: string): void {
    if (!isProfileTab(next)) return;
    setTab(next);
    // Los roles se consultan en Twitch una sola vez, al entrar a su pestaña.
    if (next === 'roles') editor.syncOnce();
  }

  const name = detail.data?.display_name || userLabel(user);
  const hasDistinctHandle =
    Boolean(user.display_name) && user.display_name?.toLowerCase() !== user.username.toLowerCase();
  const roles = getRoles({
    ...editor.roles,
    sub_tier: user.sub_tier,
    is_banned: detail.data?.is_banned ?? false,
  });

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={name}
      titleExtra={<TwitchLink username={user.username} />}
      description={<ProfileMeta handle={hasDistinctHandle ? user.username : null} roles={roles} />}
      closeLabel="Cerrar perfil"
    >
      <Tabs value={tab} onValueChange={changeTab} className="min-h-0 flex-1 gap-0">
        <TabsList
          variant="line"
          aria-label="Secciones del perfil"
          className="shrink-0 overflow-x-auto"
        >
          <TabsTrigger value="info">
            <UserCog aria-hidden="true" />
            Detalle y apodo
          </TabsTrigger>
          <TabsTrigger value="roles">
            <ShieldHalf aria-hidden="true" />
            Roles y moderación
          </TabsTrigger>
          <TabsTrigger value="history">
            <MessagesSquare aria-hidden="true" />
            Historial ({formatCompact(history.total)})
          </TabsTrigger>
        </TabsList>
        <TabsContent value="info" className={SCROLL_PANEL}>
          <InfoTab user={user} detail={detail} totalMessages={history.total} />
        </TabsContent>
        <TabsContent value="roles" className={cn(SCROLL_PANEL, 'gap-5 short:gap-2.5')}>
          <RolesTab
            user={user}
            detail={detail.data}
            isDetailPending={detail.isPending}
            editor={editor}
          />
        </TabsContent>
        <TabsContent value="history" className="flex min-h-0 flex-col">
          <HistoryTab history={history} />
        </TabsContent>
      </Tabs>
    </Drawer>
  );
}
