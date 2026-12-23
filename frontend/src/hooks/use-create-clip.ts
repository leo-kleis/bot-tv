import { useIsMutating, useMutation } from '@tanstack/react-query';

import { createClip } from '@/api/stream';
import { notify, useLive } from '@/live';

const CLIP_KEY = ['create-clip'];

/** Crea un clip del directo. El enlace llega al chat; el botón y F6 comparten el avance. */
export function useCreateClip(): {
  create: (onCreated?: () => void) => void;
  isCreating: boolean;
  isLive: boolean;
} {
  const isLive = useLive(state => state.stream.online);
  const isCreating = useIsMutating({ mutationKey: CLIP_KEY }) > 0;
  const { mutate } = useMutation({
    mutationKey: CLIP_KEY,
    mutationFn: createClip,
    onError: error => notify.error(error.message || 'No se pudo crear el clip.'),
  });
  return {
    create(onCreated) {
      if (isLive && !isCreating) mutate(undefined, { onSuccess: onCreated });
    },
    isCreating,
    isLive,
  };
}
