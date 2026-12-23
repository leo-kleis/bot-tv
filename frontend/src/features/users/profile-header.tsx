import { ExternalLink } from 'lucide-react';

import { Tip } from '@/components/tip';
import { TwitchIcon } from '@/components/twitch-icon';
import { RoleList } from '@/components/user-roles';
import type { UserRole } from '@/lib/roles';

const TWITCH_LABEL = 'Abrir canal en Twitch';

/** Enlace al canal de la persona, en una pestaña nueva. */
export function TwitchLink({ username }: { username: string }) {
  return (
    <Tip label={TWITCH_LABEL}>
      <a
        href={`https://twitch.tv/${encodeURIComponent(username)}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={TWITCH_LABEL}
        className="inline-flex min-h-6 items-center gap-1 rounded-sm border border-ring/35 bg-primary/15 px-2 py-0.5 text-micro font-semibold text-highlight transition-colors hover:border-ring hover:bg-primary/30 hover:text-foreground"
      >
        <TwitchIcon className="size-3" />
        Twitch
        <ExternalLink aria-hidden="true" className="size-3" />
      </a>
    </Tip>
  );
}

interface ProfileMetaProps {
  /** Solo cuando se distingue del nombre que se muestra. */
  handle: string | null;
  roles: readonly UserRole[];
}

/** Bajo el nombre: @usuario y roles. */
export function ProfileMeta({ handle, roles }: ProfileMetaProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      {handle && <span className="text-muted-foreground">@{handle}</span>}
      <RoleList roles={roles} />
    </div>
  );
}
