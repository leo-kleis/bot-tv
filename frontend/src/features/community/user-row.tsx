import { MessageSquare, Signature, UserCog } from 'lucide-react';

import type { ChannelUser } from '@/api/users';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { RoleList } from '@/components/user-roles';
import { FollowStatus } from '@/features/users';
import { formatNumber } from '@/lib/format';
import { getRoles } from '@/lib/roles';

// Por debajo de 680 px de ancho del contenedor la fila pasa a ser una tarjeta de tres áreas.
const CELL = 'px-4 py-3 whitespace-normal @max-[680px]:block @max-[680px]:min-w-0 @max-[680px]:p-0';

interface UserRowProps {
  user: ChannelUser;
  onOpenProfile: (user: ChannelUser) => void;
  isOther: boolean;
}

export function UserRow({ user, onOpenProfile, isOther }: UserRowProps) {
  const name = user.display_name || user.username;
  const hasHandle =
    Boolean(user.display_name) && user.display_name?.toLowerCase() !== user.username.toLowerCase();
  const open = () => onOpenProfile(user);

  return (
    // Tocar en cualquier parte de la fila abre el perfil. El botón "Ver perfil" no tiene su propio
    // manejador: su clic sube hasta la fila, así que sirve también con teclado.
    <TableRow
      className="cursor-pointer border-line-soft hover:bg-foreground/2 @max-[680px]:grid @max-[680px]:grid-cols-[minmax(0,1fr)_auto] @max-[680px]:items-center @max-[680px]:gap-x-2.5 @max-[680px]:gap-y-1 @max-[680px]:px-3 @max-[680px]:py-2.5 @max-[680px]:[grid-template-areas:'user_actions'_'roles_actions'_'status_actions']"
      onClick={open}
    >
      <TableCell className={`${CELL} @max-[680px]:[grid-area:user]`}>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="max-w-45 truncate font-semibold text-foreground @max-[680px]:max-w-full @max-[680px]:text-body @max-[680px]:wrap-break-word @max-[680px]:whitespace-normal short:text-body-sm">
            {name}
          </span>
          {(user.nickname || hasHandle) && (
            <span className="flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
              {user.nickname && (
                <Tip label="Apodo en la app">
                  <span className="inline-flex max-w-30 items-center gap-1 truncate text-highlight">
                    <Signature aria-hidden="true" className="size-3 shrink-0" />
                    {user.nickname}
                  </span>
                </Tip>
              )}
              {hasHandle && <span>@{user.username}</span>}
            </span>
          )}
          {user.message_count > 0 && (
            <Tip label="Mensajes registrados">
              <span className="inline-flex w-fit items-center gap-1 text-micro text-muted-foreground tabular-nums">
                <MessageSquare aria-hidden="true" className="size-3" />
                {formatNumber(user.message_count)}
              </span>
            </Tip>
          )}
        </div>
      </TableCell>
      <TableCell className={`${CELL} @max-[680px]:mt-0.5 @max-[680px]:[grid-area:roles]`}>
        <RoleList roles={getRoles(user)} />
      </TableCell>
      <TableCell className={`${CELL} @max-[680px]:mt-0.5 @max-[680px]:[grid-area:status]`}>
        <FollowStatus user={user} isOther={isOther} />
      </TableCell>
      <TableCell className={`${CELL} @max-[680px]:self-center @max-[680px]:[grid-area:actions]`}>
        <div className="flex flex-wrap justify-center gap-1.5 @max-[680px]:justify-end">
          <Tip label={isOther ? 'Ver perfil y mensajes' : 'Ver perfil y gestionar usuario'}>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label={`Ver perfil de ${name}`}
              className="@max-[680px]:px-2.5 @max-[680px]:text-micro"
            >
              <UserCog aria-hidden="true" />
              Ver perfil
            </Button>
          </Tip>
        </div>
      </TableCell>
    </TableRow>
  );
}
