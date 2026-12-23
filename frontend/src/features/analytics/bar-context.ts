import { createContext } from 'react';

import type { BarNavigation } from './bar-navigation';

interface ChartBars extends Pick<BarNavigation, 'barProps' | 'restoreFocus'> {
  /** Colores de las barras: clases `fill-*` y `stroke-*` del tema. */
  className: string;
}

/**
 * Lo que `ChartBar` necesita de su gráfico. Va por contexto y no como prop de Recharts: así, mover
 * el foco vuelve a dibujar las barras sin volver a dibujar el gráfico.
 */
export const ChartBarsContext = createContext<ChartBars>({
  className: '',
  barProps: () => null,
  restoreFocus: () => undefined,
});
