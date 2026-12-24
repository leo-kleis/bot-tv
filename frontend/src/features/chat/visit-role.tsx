import { Gem, type LucideIcon, Shield, Star, UserRound } from 'lucide-react';

import type { VisitRole } from '@/live';
import { cn } from '@/lib/utils';

const ROLES: Record<VisitRole, { label: string; icon: LucideIcon; tone: string }> = {
  moderator: { label: 'Moderador', icon: Shield, tone: 'fill-current text-role-moderator' },
  vip: { label: 'VIP', icon: Gem, tone: 'text-role-vip' },
  subscriber: { label: 'Suscriptor', icon: Star, tone: 'fill-current text-role-subscriber' },
  none: { label: 'Sin rol', icon: UserRound, tone: 'text-muted-foreground' },
};

/** Tu rol en un canal ajeno. */
export function VisitRoleLabel({ role, className }: { role: VisitRole; className?: string }) {
  const { label, icon: Icon, tone } = ROLES[role];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 text-body-sm font-semibold whitespace-nowrap text-soft-foreground',
        className
      )}
    >
      <Icon aria-hidden="true" className={cn('size-4', tone)} />
      <span className="sr-only">Tu rol: </span>
      {label}
    </span>
  );
}
