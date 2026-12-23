import { useEffect, useEffectEvent } from 'react';
import { useLocation } from 'react-router';

import { useCreateClip } from '@/hooks/use-create-clip';
import { PATHS } from '@/lib/paths';
import { notify } from '@/live';

const CLIP_KEY_NAME = 'F6';

/** F6 crea un clip desde cualquier vista mientras el canal está en vivo. */
export function useClipShortcut(): void {
  const isChat = useLocation().pathname === PATHS.chat;
  const { create, isLive } = useCreateClip();

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    // Sin directo, F6 conserva lo que hace en el navegador.
    if (event.key !== CLIP_KEY_NAME || !isLive) return;
    event.preventDefault();
    create(() => {
      if (!isChat) notify.success('Clip creado. El enlace está en el chat.');
    });
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
