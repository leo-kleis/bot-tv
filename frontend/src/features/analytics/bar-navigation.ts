import { useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';

const BAR_INDEX_ATTRIBUTE = 'data-bar-index';

/** Lo que una barra que se puede abrir lleva en el SVG. */
export interface BarInteraction {
  role: 'button';
  tabIndex: 0 | -1;
  'aria-label': string;
  'data-bar-index': number;
  onFocus: () => void;
  onClick: () => void;
}

export interface BarNavigation {
  /** Para `ChartContainer`: el grupo y las teclas. */
  containerProps: {
    role: 'group';
    ref: RefObject<HTMLDivElement | null>;
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
    onBlur: () => void;
  };
  /** Atributos de la barra `index`; null si no abre nada (por ejemplo, una sin mensajes). */
  barProps: (index: number) => BarInteraction | null;
  /** La barra `index` se acaba de crear: toma el foco si reemplaza a la que lo tenía. */
  restoreFocus: (index: number) => void;
}

/**
 * Barras de un gráfico que se abren con el teclado: una sola parada de Tab en todo el gráfico,
 * flechas, Inicio y Fin para moverse entre las barras que abren algo, y Enter o Espacio para abrir.
 * `labels[i]` es el nombre de la barra `i`, o null si no abre nada.
 */
export function useBarNavigation(
  labels: readonly (string | null)[],
  onOpen: (index: number) => void
): BarNavigation {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [lastFocused, setLastFocused] = useState(0);
  // Sigue en verdadero si la barra enfocada desapareció: React no avisa del `blur` de lo que quita.
  const hasFocus = useRef(false);

  const indexes = labels.flatMap((label, index) => (label === null ? [] : [index]));
  // Si la barra recordada ya no abre nada (datos nuevos), la parada pasa a la primera que sí.
  const current = indexes.includes(lastFocused) ? lastFocused : (indexes[0] ?? -1);

  function focusBar(index: number | undefined): void {
    if (index === undefined) return;
    setLastFocused(index);
    containerRef.current?.querySelector<SVGElement>(`[${BAR_INDEX_ATTRIBUTE}="${index}"]`)?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (!(event.target instanceof Element)) return;
    const raw = event.target.getAttribute(BAR_INDEX_ATTRIBUTE);
    if (raw === null) return;
    const index = Number(raw);
    const position = indexes.indexOf(index);

    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        focusBar(indexes[position + 1]);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        focusBar(indexes[position - 1]);
        break;
      case 'Home':
        focusBar(indexes[0]);
        break;
      case 'End':
        focusBar(indexes.at(-1));
        break;
      case 'Enter':
      case ' ':
        onOpen(index);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  return {
    containerProps: {
      role: 'group',
      ref: containerRef,
      onKeyDown,
      onBlur: () => {
        hasFocus.current = false;
      },
    },
    restoreFocus(index) {
      if (!hasFocus.current || index !== current || document.activeElement !== document.body)
        return;
      containerRef.current
        ?.querySelector<SVGElement>(`[${BAR_INDEX_ATTRIBUTE}="${index}"]`)
        ?.focus({ preventScroll: true });
    },
    barProps(index) {
      const label = labels[index];
      if (label == null) return null;
      return {
        role: 'button',
        tabIndex: index === current ? 0 : -1,
        'aria-label': label,
        'data-bar-index': index,
        onFocus: () => {
          hasFocus.current = true;
          setLastFocused(index);
        },
        onClick: () => onOpen(index),
      };
    },
  };
}
