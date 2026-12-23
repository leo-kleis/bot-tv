import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { syncUserRoles, updateUserRoles, type UserDetail } from '@/api/users';
import { notify } from '@/live';

import { type ProfileUser, userLabel } from './profile-user';
import { useApplyUserChange } from './use-profile-cache';

export type EditableRole = 'is_moderator' | 'is_vip' | 'is_bot';

export interface RoleValues {
  is_moderator: boolean;
  is_vip: boolean;
  is_bot: boolean;
  is_subscriber: boolean;
}

interface RoleSource {
  is_moderator?: boolean | undefined;
  is_vip?: boolean | undefined;
  is_bot?: boolean | undefined;
  is_subscriber?: boolean | undefined;
}

/**
 * Roles que se pueden cambiar en el perfil. Los valores parten de lo que Twitch dijo al sincronizar,
 * si no del detalle y, antes de eso, de lo que trae la persona. Lo que se mueve en los
 * interruptores queda aparte (`edits`) y gana siempre: así tampoco se pierde al guardar.
 */
export function useRoleEditor(user: ProfileUser, detail: UserDetail | undefined) {
  const label = userLabel(user);
  const applyChange = useApplyUserChange(user.username);
  const [edits, setEdits] = useState<Partial<Record<EditableRole, boolean>>>({});

  const sync = useMutation({
    mutationFn: () => syncUserRoles(user.username),
    onSuccess: roles =>
      applyChange({
        is_bot: roles.is_bot,
        is_moderator: roles.is_moderator,
        is_vip: roles.is_vip,
        is_subscriber: roles.is_subscriber,
      }),
  });

  const source: RoleSource = sync.data ?? detail ?? user;
  const roles: RoleValues = {
    is_moderator: edits.is_moderator ?? Boolean(source.is_moderator),
    is_vip: edits.is_vip ?? Boolean(source.is_vip),
    is_bot: edits.is_bot ?? Boolean(source.is_bot),
    is_subscriber: Boolean(source.is_subscriber),
  };

  const save = useMutation({
    mutationFn: () =>
      updateUserRoles({
        username: user.username,
        is_bot: roles.is_bot,
        is_moderator: roles.is_moderator,
        is_vip: roles.is_vip,
      }),
    onSuccess: () => {
      applyChange({ is_bot: roles.is_bot, is_moderator: roles.is_moderator, is_vip: roles.is_vip });
      notify.success(`Roles de ${label} actualizados.`);
    },
    onError: error => notify.error(error.message),
  });

  return {
    roles,
    setRole: (role: EditableRole, value: boolean) =>
      setEdits(previous => ({ ...previous, [role]: value })),
    isSyncing: sync.isPending,
    isSaving: save.isPending,
    // Guardar tapa el fallo de la sincronización, como al guardar de nuevo.
    error: (save.isIdle ? sync.error : save.error)?.message ?? null,
    /** Una sola vez por perfil abierto, aunque haya fallado. */
    syncOnce: () => {
      if (sync.isIdle) sync.mutate();
    },
    save: () => save.mutate(),
  };
}
