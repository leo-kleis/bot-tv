import { useMutation } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';

export interface OutsideTrip<V> {
  go: (variables: V) => void;
  /** Desde el clic hasta que se abre la otra página. */
  isLeaving: boolean;
  error: Error | null;
}

/** Pide al servidor la página de otro sitio (Twitch o Google) a la que hay que ir, y va. */
export function useOutsideTrip<V = void>(
  start: (variables: V) => Promise<{ url: string }>,
  onError?: (error: Error) => void
): OutsideTrip<V> {
  const trip = useMutation({
    mutationFn: start,
    onSuccess: ({ url }) => window.location.assign(url),
    onError: error => onError?.(error),
  });
  // Volver con el botón atrás muestra la página como quedó, con el botón todavía esperando.
  const reset = useEffectEvent(() => trip.reset());
  useEffect(() => {
    const listener = (event: PageTransitionEvent) => event.persisted && reset();
    window.addEventListener('pageshow', listener);
    return () => window.removeEventListener('pageshow', listener);
  }, []);
  return { go: trip.mutate, isLeaving: trip.isPending || trip.isSuccess, error: trip.error };
}
