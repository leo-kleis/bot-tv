import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';

import { chatAccountsQuery } from '@/api/chat';
import type { ProfileUser } from '@/features/users';

import { ChannelUsersPanel } from './channel-users';
import { ChatComposer } from './chat-composer';
import { ChatHeader } from './chat-header';
import { MessageFeed } from './message-feed';

// Se descarga después de mostrar el chat, para que ya esté cuando se abra el primer perfil.
const UserProfileDrawer = lazy(async () => ({
  default: (await import('@/features/users')).UserProfileDrawer,
}));

/** El chat del canal en vivo, con quién está y las acciones de moderación. */
export function ChatView() {
  const { data: accounts = [] } = useQuery(chatAccountsQuery());
  const channel = accounts.find(account => account.type === 'broadcaster') ?? accounts[0];
  const [profile, setProfile] = useState<ProfileUser | null>(null);

  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 appear-children flex-col">
        <ChatHeader />
        <MessageFeed channelId={channel?.user_id ?? ''} onOpenProfile={setProfile} />
        <ChatComposer accounts={accounts} defaultSender={channel} />
      </div>
      <ChannelUsersPanel onOpenProfile={setProfile} />
      <Suspense fallback={null}>
        <UserProfileDrawer user={profile} onClose={() => setProfile(null)} />
      </Suspense>
    </div>
  );
}
