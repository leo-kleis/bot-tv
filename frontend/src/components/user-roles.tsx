import { Ban, Bot, Crown, Gem, type LucideIcon, Shield, Star } from 'lucide-react';

import { Tip } from '@/components/tip';
import type { UserRole } from '@/lib/roles';
import { cn } from '@/lib/utils';

const ROLE_STYLE: Record<UserRole['id'], { icon: LucideIcon; className: string }> = {
  owner: { icon: Crown, className: 'fill-current text-role-owner' },
  moderator: { icon: Shield, className: 'fill-current text-role-moderator' },
  vip: { icon: Gem, className: 'text-role-vip' },
  subscriber: { icon: Star, className: 'fill-current text-role-subscriber' },
  bot: { icon: Bot, className: 'text-role-bot' },
  banned: { icon: Ban, className: 'text-role-banned' },
};

/** Iconos de rol, para poner antes de un nombre. */
export function RoleIcons({ roles }: { roles: readonly UserRole[] }) {
  if (roles.length === 0) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.25 self-center">
      {roles.map(({ id, label }) => {
        const { icon: Icon, className } = ROLE_STYLE[id];
        return (
          <Tip key={id} label={label}>
            <span className="inline-flex">
              <Icon aria-hidden="true" className={cn('size-3.25', className)} />
              <span className="sr-only">{label}</span>
            </span>
          </Tip>
        );
      })}
    </span>
  );
}

/** Roles escritos con su icono: el color va en el icono y el nombre se lee como texto. */
export function RoleList({ roles }: { roles: readonly UserRole[] }) {
  if (roles.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-3.5 gap-y-1">
      {roles.map(({ id, label }) => {
        const { icon: Icon, className } = ROLE_STYLE[id];
        return (
          <li
            key={id}
            className="inline-flex items-center gap-1.5 text-body-sm whitespace-nowrap text-soft-foreground"
          >
            <Icon aria-hidden="true" className={cn('size-3.5', className)} />
            {label}
          </li>
        );
      })}
    </ul>
  );
}
