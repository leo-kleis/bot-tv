import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Distancia al final, en px, que todavía cuenta como estar leyendo lo último. */
const END_THRESHOLD_PX = 60;

interface FollowEnd {
  /** Para el elemento que se desplaza. */
  scrollRef: RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  isAtEnd: boolean;
  goToEnd: () => void;
}

/** Mantiene a la vista lo último de una lista, salvo que la persona haya subido a leer. */
export function useFollowEnd(items: unknown): FollowEnd {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isFollowing = useRef(true);
  const lastTop = useRef(0);
  const [isAtEnd, setIsAtEnd] = useState(true);

  function stickToEnd(): void {
    const element = scrollRef.current;
    if (element && isFollowing.current) element.scrollTop = element.scrollHeight;
  }

  useLayoutEffect(stickToEnd, [items]);

  // También cuando cambia el alto sin llegar nada: un emote que carga, otro tamaño de texto, el
  // teclado del teléfono.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(stickToEnd);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return {
    scrollRef,
    onScroll() {
      const element = scrollRef.current;
      if (!element) return;
      const { scrollTop, scrollHeight, clientHeight } = element;
      const atEnd = scrollHeight - scrollTop - clientHeight < END_THRESHOLD_PX;
      // Solo subir deja de seguir: que crezca la lista también aleja del final.
      if (atEnd) isFollowing.current = true;
      else if (scrollTop < lastTop.current) isFollowing.current = false;
      lastTop.current = scrollTop;
      setIsAtEnd(atEnd || isFollowing.current);
    },
    isAtEnd,
    goToEnd() {
      isFollowing.current = true;
      setIsAtEnd(true);
      stickToEnd();
    },
  };
}
