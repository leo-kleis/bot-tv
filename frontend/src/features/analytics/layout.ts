// Los cortes del contenedor `view` son los de la vista anterior: hasta 560, de 561 a 960 y desde
// 961 px. `@max-[561px]` es "menos de 561", o sea hasta 560. `short:` va al final del CSS, así
// que en horizontal gana sobre los cortes del contenedor (se comprobó compilando index.css).

/** Tarjeta de cifra o de gráfico. */
export const CARD_CLASS = 'min-w-0 rounded-lg border border-line-soft bg-secondary/80';

const FIGURES_CLASS =
  'grid w-full gap-3 *:min-w-0 @max-[961px]/view:gap-2.5 @max-[561px]/view:gap-2 short:gap-1.5';

/** Las cinco cifras del canal propio: de a dos por línea, la última la ocupa entera. */
export const FIGURES_GRID_CLASS = `${FIGURES_CLASS} grid-cols-[repeat(auto-fit,minmax(180px,1fr))] @max-[561px]/view:grid-cols-2 @max-[561px]/view:[&>*:last-child]:col-span-full @min-[961px]/view:grid-cols-5 short:grid-cols-5 short:[&>*:last-child]:col-span-1`;

/** Las cuatro de un canal ajeno. */
export const OTHER_FIGURES_GRID_CLASS = `${FIGURES_CLASS} grid-cols-2 @min-[680px]/view:grid-cols-4 short:grid-cols-4`;

export const CHARTS_GRID_CLASS =
  'grid w-full grid-cols-1 gap-4 *:min-w-0 @max-[961px]/view:gap-3.5 @max-[561px]/view:gap-3 @min-[961px]/view:grid-cols-2 short:grid-cols-2 short:gap-2';

/** Alto de un gráfico de ejes. */
export const CHART_HEIGHT_CLASS = 'h-65 @max-[961px]/view:h-62.5 @max-[561px]/view:h-55 short:h-45';

/** Alto del gráfico de anillo. */
export const DOUGHNUT_HEIGHT_CLASS =
  'h-62.5 @max-[961px]/view:h-57.5 @max-[561px]/view:h-50 short:h-42.5';

/** Alto del aviso de "sin datos" de cada gráfico. */
export const CHART_EMPTY_HEIGHT_CLASS = 'h-55 short:h-40';

export const CHART_MARGIN = { top: 8, right: 8, bottom: 4, left: 4 } as const;

/** Rejilla tenue de los gráficos: el mismo borde que separa las tarjetas. */
export const GRID_STROKE = 'var(--line-soft)';

/** Centra el título del eje vertical, que se escribe girado. */
export const AXIS_TITLE_STYLE = { textAnchor: 'middle' } as const;

/**
 * Cómo aparecen las tarjetas: una tras otra al abrir la vista, sin espera si antes se vio el esqueleto
 * (`loaded`), o en su lugar.
 */
export const ENTRANCE_CLASS = {
  opening: 'appear-children',
  loaded: 'appear-children [--appear-base:0ms]',
  none: '',
} as const;
