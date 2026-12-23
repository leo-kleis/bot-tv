import { useState } from 'react';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Los gráficos se animan al aparecer y nunca más: un refresco o un cambio de intervalo no mueve
 * nada. Con movimiento reducido no se animan ni la primera vez.
 */
export function useIntroAnimation(): {
  isAnimationActive: boolean;
  onAnimationEnd: () => void;
} {
  const [active, setActive] = useState(() => !window.matchMedia(REDUCED_MOTION_QUERY).matches);
  return { isAnimationActive: active, onAnimationEnd: () => setActive(false) };
}
