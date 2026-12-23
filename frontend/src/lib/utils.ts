import { createCn } from 'cn/config';

// The type scale classes (text-caption, text-h1...) are font sizes. Without this list, cn reads them
// as text colors and drops one of `text-caption text-muted-foreground`. Keep it in step with the
// type scale of @claude-ds/tokens (build-registry checks it).
export const TYPE_SCALE = [
  'display',
  'h1',
  'h2',
  'h3',
  'h4',
  'body-lg',
  'body',
  'body-sm',
  'label',
  'caption',
  'code',
  // Propios de bot-tv (styles/index.css).
  'micro',
  'reading',
] as const;

// Sombras de styles/index.css: sin esta lista, `shadow-none` no quitaría una de ellas.
const SHADOWS = ['well', 'raised', 'raised-hover', 'primary', 'primary-hover', 'focus'] as const;

export const cn = createCn({
  extend: {
    classGroups: { 'font-size': [{ text: [...TYPE_SCALE] }], shadow: [{ shadow: [...SHADOWS] }] },
  },
});

// The motion tokens for code that cannot read a CSS variable (motion, dnd-kit, the Web Animations
// API): the productive values of --duration-* (ms) and --ds-ease-* (MOT-020). CSS keeps using the
// variables, which follow the expressive profile too (MOT-021). build-registry checks these against
// @claude-ds/tokens. --duration-chart is left out: it is never for interface motion (MOT-016).
export const MOTION_DURATION_MS = {
  fast: 100,
  quick: 150,
  moderate: 200,
  slow: 300,
} as const;

export const MOTION_EASE = {
  standard: [0.2, 0, 0, 1],
  enter: [0, 0, 0, 1],
  exit: [0.3, 0, 1, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** A motion easing as a CSS timing function, for the Web Animations API and dnd-kit. */
export function motionEaseCss(name: keyof typeof MOTION_EASE): string {
  return `cubic-bezier(${MOTION_EASE[name].join(', ')})`;
}
