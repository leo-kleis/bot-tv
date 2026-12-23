import { html, createPortal, useState, useRef, useEffect, useLayoutEffect } from 'preact-setup';

const SHOW_DELAY_MS = 350;
const HIDE_DELAY_MS = 120;
const VIEWPORT_MARGIN_PX = 8;
const ANCHOR_GAP_PX = 8;
const ARROW_EDGE_PX = 12;
const TOOLTIP_ID = 'ui-tooltip';

/**
 * @param {EventTarget | null} target
 * @returns {HTMLElement | null}
 */
function findAnchor(target) {
  const anchor = target instanceof Element ? target.closest('[data-tooltip]') : null;
  return anchor instanceof HTMLElement ? anchor : null;
}

/**
 * Capa única de tooltips: muestra el texto de `data-tooltip` del elemento apuntado o enfocado.
 * Va en un portal con posición fija para que ningún contenedor con `overflow` lo recorte.
 */
export function TooltipLayer() {
  /** @type {[{ anchor: HTMLElement, text: string } | null, (value: { anchor: HTMLElement, text: string } | null) => void]} */
  const [tip, setTip] = useState(null);
  /** @type {import('preact').RefObject<HTMLDivElement | null>} */
  const tipRef = useRef(null);

  useEffect(() => {
    /** @type {HTMLElement | null} */
    let current = null;
    let usingKeyboard = false;
    let timer = 0;

    function hide() {
      clearTimeout(timer);
      current = null;
      setTip(null);
    }

    /**
     * @param {HTMLElement} anchor
     * @param {number} delay
     */
    function show(anchor, delay) {
      clearTimeout(timer);
      current = anchor;
      timer = setTimeout(() => {
        const text = anchor.dataset.tooltip;
        // Con su menú abierto, el tooltip taparía las opciones
        const isExpanded = anchor.getAttribute('aria-expanded') === 'true';
        if (!text || !anchor.isConnected || isExpanded) {
          hide();
          return;
        }
        setTip({ anchor, text });
      }, delay);
    }

    /** @param {PointerEvent} e */
    function handlePointerOver(e) {
      if (e.pointerType === 'touch') return;
      if (e.target instanceof Node && tipRef.current?.contains(e.target)) {
        clearTimeout(timer);
        return;
      }
      const anchor = findAnchor(e.target);
      if (anchor) {
        show(anchor, anchor === current ? 0 : SHOW_DELAY_MS);
      } else if (current) {
        clearTimeout(timer);
        timer = setTimeout(hide, HIDE_DELAY_MS);
      }
    }

    function handlePointerDown() {
      usingKeyboard = false;
      hide();
    }

    /** @param {KeyboardEvent} e */
    function handleKeyDown(e) {
      usingKeyboard = true;
      if (e.key === 'Escape') hide();
    }

    /** @param {FocusEvent} e */
    function handleFocusIn(e) {
      const anchor = usingKeyboard ? findAnchor(e.target) : null;
      if (anchor) {
        show(anchor, 0);
      } else {
        hide();
      }
    }

    // Solo si se mueve el elemento: el chat se desplaza con cada mensaje nuevo
    /** @param {Event} e */
    function handleScroll(e) {
      if (current && e.target instanceof Node && e.target.contains(current)) hide();
    }

    const root = document.documentElement;
    document.addEventListener('pointerover', handlePointerOver);
    root.addEventListener('pointerleave', hide);
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('click', hide, true);
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', hide);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerover', handlePointerOver);
      root.removeEventListener('pointerleave', hide);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('click', hide, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', hide);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', hide);
    };
  }, []);

  // Centrado bajo el elemento; pasa arriba si no cabe y nunca sale de la ventana
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!tip || !el) return;

    const anchorRect = tip.anchor.getBoundingClientRect();
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    const anchorCenter = anchorRect.left + anchorRect.width / 2;
    const maxLeft = window.innerWidth - width - VIEWPORT_MARGIN_PX;
    const left = Math.max(VIEWPORT_MARGIN_PX, Math.min(anchorCenter - width / 2, maxLeft));
    const below = anchorRect.bottom + ANCHOR_GAP_PX;
    const fitsBelow = below + height + VIEWPORT_MARGIN_PX <= window.innerHeight;
    const arrowX = Math.max(ARROW_EDGE_PX, Math.min(anchorCenter - left, width - ARROW_EDGE_PX));

    el.dataset.side = fitsBelow ? 'bottom' : 'top';
    el.style.left = `${left}px`;
    el.style.top = `${fitsBelow ? below : anchorRect.top - ANCHOR_GAP_PX - height}px`;
    el.style.setProperty('--tooltip-arrow-x', `${arrowX}px`);

    // Si el texto ya es el nombre accesible, describirlo otra vez lo haría leer dos veces
    if (tip.anchor.getAttribute('aria-label') === tip.text) return;
    tip.anchor.setAttribute('aria-describedby', TOOLTIP_ID);
    return () => tip.anchor.removeAttribute('aria-describedby');
  }, [tip]);

  if (!tip) return null;

  return createPortal(
    html`<div id=${TOOLTIP_ID} class="ui-tooltip" role="tooltip" ref=${tipRef}>${tip.text}</div>`,
    document.body
  );
}
