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
