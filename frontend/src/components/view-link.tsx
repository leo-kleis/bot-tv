import type { ComponentProps, MouseEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { changeView, isViewChangeQueued } from '@/lib/view-change';

/** Falso si el clic pide otra cosa, como abrir en una pestaña nueva del navegador. */
function opensHere(event: MouseEvent): boolean {
  const hasModifier = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
  return event.button === 0 && !hasModifier && !event.defaultPrevented;
}

interface ViewLinkProps extends Omit<ComponentProps<typeof Link>, 'to' | 'replace'> {
  to: string;
}

/** Enlace a otra vista de la app, con la animación del cambio. */
export function ViewLink({ to, onClick, ...props }: ViewLinkProps) {
  const navigate = useNavigate();
  const isOpen = useLocation().pathname === to;

  function handleClick(event: MouseEvent<HTMLAnchorElement>): void {
    onClick?.(event);
    // Con otro cambio en cola, la vista abierta está por dejar de serlo: este clic va después.
    if (!opensHere(event) || (isOpen && !isViewChangeQueued())) return;
    event.preventDefault();
    changeView(() => void navigate(to));
  }

  // Volver a la vista abierta no agrega otra entrada para el botón atrás.
  return <Link {...props} to={to} replace={isOpen} onClick={handleClick} />;
}
