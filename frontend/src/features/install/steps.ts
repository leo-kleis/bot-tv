import { useMutation } from '@tanstack/react-query';

import { finishStep, type InstallStep } from '@/api/install';

export interface StepProps {
  onDone: (next: InstallStep) => void;
}

export function useFinishStep(step: InstallStep, onDone: StepProps['onDone']) {
  return useMutation({
    mutationFn: () => finishStep(step),
    onSuccess: ({ step: next }) => onDone(next),
  });
}

/** Largo máximo de una clave que se copia de Twitch o de Google. */
export const MAX_KEY_LENGTH = 200;
export const NO_SPACES = 'No lleva espacios: cópiala otra vez.';

export function hasSpaces(text: string): boolean {
  return /\s/.test(text);
}
