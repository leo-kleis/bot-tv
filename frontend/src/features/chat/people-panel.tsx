import type { ReactNode } from 'react';

import { Drawer } from '@/components/drawer';
import { UserAvatar } from '@/components/user-avatar';
import { RoleIcons } from '@/components/user-roles';
import { useScreen } from '@/hooks/use-screen';
import type { UserRole } from '@/lib/roles';
import { cn } from '@/lib/utils';

const TITLE = 'En canal';

/** Una persona de la lista. La comparten los dos chats. */
export function PersonButton({
  name,
  color,
  userId,
  picture,
  roles,
  details,
  extra,
  isGone = false,
  onClick,
}: {
  name: string;
  color: string;
  userId: string | null;
  picture?: string;
  roles: UserRole[];
  /** Bajo el nombre. Sin nada, la fila queda de una línea. */
  details?: string;
  extra?: ReactNode;
  isGone?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={[`Ver perfil de ${name}`, ...roles.map(role => role.label)].join(', ')}
      // `content-visibility`: pueden ser cientos y solo se dibujan los que se ven.
      className={cn(
        'mb-1 flex w-full min-w-0 items-center gap-2.5 rounded-sm px-2.5 py-2 text-left -outline-offset-2 transition-[background-color,opacity] [contain-intrinsic-size:auto_54px] [content-visibility:auto] hover:bg-secondary focus-visible:bg-secondary short:mb-0.5 short:px-2 short:py-1',
        isGone && 'opacity-45 grayscale-35 hover:opacity-75 focus-visible:opacity-75'
      )}
      onClick={onClick}
    >
      <UserAvatar userId={userId} picture={picture} name={name} color={color} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <RoleIcons roles={roles} />
          <span className="min-w-0 flex-1 truncate text-body-sm font-semibold" style={{ color }}>
            {name}
          </span>
        </span>
        {(details || extra) && (
          <span className="flex min-w-0 items-center justify-between gap-1.5 text-micro text-muted-foreground">
            <span className="min-w-0 flex-1 truncate">{details}</span>
            {extra}
          </span>
        )}
      </span>
    </button>
  );
}

/** Quién está en el chat: fija junto a los mensajes en escritorio, y un panel en lo demás. */
export function PeoplePanel({
  isOpen,
  onClose,
  titleExtra,
  children,
}: {
  /** En escritorio siempre está a la vista. */
  isOpen: boolean;
  onClose: () => void;
  titleExtra?: ReactNode;
  children: ReactNode;
}) {
  const isDesktop = useScreen() === 'desktop';

  if (isDesktop) {
    return (
      <aside
        aria-labelledby="en-canal"
        className="flex h-full w-67.5 shrink-0 appear-3 flex-col border-l bg-popover"
      >
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-line-soft px-4">
          <h2 id="en-canal" className="text-label text-muted-foreground">
            {TITLE}
          </h2>
          {titleExtra}
        </div>
        {children}
      </aside>
    );
  }
  return (
    <Drawer
      open={isOpen}
      onClose={onClose}
      size="narrow"
      title={TITLE}
      titleExtra={titleExtra}
      closeLabel="Cerrar panel de usuarios"
    >
      {children}
    </Drawer>
  );
}
