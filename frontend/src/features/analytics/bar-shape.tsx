import { use, useEffectEvent, useLayoutEffect } from 'react';
import { Rectangle } from 'recharts';
import type { BarShapeProps } from 'recharts';

import { cn } from '@/lib/utils';

import { ChartBarsContext } from './bar-context';

const BAR_RADIUS = 4;

/**
 * Barra de los gráficos. Si abre algo es un botón del SVG con su nombre; con el foco del teclado
 * se le dibuja un borde claro, porque el contorno del navegador no siempre se pinta sobre un SVG.
 *
 * Recharts vuelve a crear las barras cada vez que dibuja el gráfico (datos nuevos, otro ancho): la
 * que reemplaza a la enfocada recupera el foco.
 */
export function ChartBar({ x, y, width, height, index }: BarShapeProps) {
  const { className, barProps, restoreFocus } = use(ChartBarsContext);
  const interaction = barProps(index);
  const handleMount = useEffectEvent(() => restoreFocus(index));
  useLayoutEffect(() => handleMount(), []);

  return (
    <Rectangle
      x={x}
      y={y}
      width={width}
      height={height}
      radius={BAR_RADIUS}
      strokeWidth={1}
      className={cn(
        className,
        interaction &&
          'cursor-pointer focus-visible:stroke-highlight focus-visible:[stroke-width:3px]'
      )}
      {...interaction}
    />
  );
}
