import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

interface UserAvatarProps {
  userId: string | null | undefined;
  /** Dirección de la foto, para quien la app no conoce. */
  picture?: string | null;
  name: string;
  /** Fondo de la inicial; `readableColor` da uno donde el texto oscuro siempre se lee. */
  color: string;
  /** En vez de la inicial, para quien no es una persona. */
  icon?: LucideIcon;
  className?: string;
}

/** Foto de Twitch sobre la inicial del nombre, que queda a la vista si no hay foto. */
export function UserAvatar({
  userId,
  picture,
  name,
  color,
  icon: Icon,
  className,
}: UserAvatarProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const source = picture ?? (userId ? `/api/avatar/${encodeURIComponent(userId)}` : null);

  return (
    <Avatar
      className={cn(
        'overflow-hidden text-caption font-bold phone:size-7 phone:text-micro short:size-6.5 short:text-micro',
        className
      )}
      style={{ background: color }}
    >
      <AvatarFallback
        aria-hidden="true"
        className="bg-transparent text-[length:inherit] text-background"
      >
        {Icon ? <Icon className="size-3/5" /> : name.charAt(0).toUpperCase() || '?'}
      </AvatarFallback>
      {source && source !== failed && (
        // `loading="lazy"`: el chat puede tener cientos y solo se piden los que se ven.
        <img
          src={source}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full object-cover"
          onError={() => setFailed(source)}
        />
      )}
    </Avatar>
  );
}
