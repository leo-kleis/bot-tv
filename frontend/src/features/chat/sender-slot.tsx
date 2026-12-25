import type { ReactNode } from 'react';

import { UserAvatar } from '@/components/user-avatar';

/** Lugar de la cuenta que escribe, antes del texto. Lo comparten los dos chats. */
export function SenderSlot({ children }: { children: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-2 self-center after:h-5 after:w-px after:bg-border">
      {children}
    </div>
  );
}

export function SenderAvatar({
  userId,
  name,
  color,
}: {
  userId: string | undefined;
  name: string;
  color: string;
}) {
  return (
    <UserAvatar
      userId={userId}
      name={name}
      color={color}
      className="size-7 text-body-sm phone:text-body-sm short:size-7 short:text-body-sm"
    />
  );
}
