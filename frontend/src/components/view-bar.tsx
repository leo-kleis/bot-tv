import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { type ReactNode, useRef } from 'react';
import { useLocation } from 'react-router';

import { CHANNELS_KEY, leaveChannel } from '@/api/channels';
import { Button } from '@/components/ui/button';
import { ViewLink } from '@/components/view-link';
import { useRescueFocus } from '@/hooks/use-rescue-focus';
import { cn } from '@/lib/utils';
import { notify, useLive } from '@/live';

/** La franja de arriba de una vista: qué se ve, a la izquierda, y sus botones a la derecha. */
export function ViewStrip({ start, children }: { start: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line-soft bg-panel px-4 text-label text-muted-foreground short:h-9 short:px-3 slim:px-2.5">
      <div className="flex min-w-0 items-center gap-3">{start}</div>
      {/* `*:`: cada botón se toca en 44 px en el teléfono, aunque la franja los muestre bajos. */}
      <div className="flex shrink-0 gap-2 *:relative phone:*:touch-area short:*:touch-area slim:gap-1.5">
        {children}
      </div>
    </div>
  );
}

function LeaveButton() {
  const queryClient = useQueryClient();
  const leave = useMutation({
    mutationFn: leaveChannel,
    // Quién está en vivo, y cuándo se visitó, pudo cambiar.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHANNELS_KEY }),
    onError: error => notify.error(error.message),
  });
  return (
    <Button variant="toolbar" size="xs" blocked={leave.isPending} onClick={() => leave.mutate()}>
      <LogOut aria-hidden="true" />
      <span>
        Salir<span className="slim:sr-only"> del canal</span>
      </span>
    </Button>
  );
}

const OPTION =
  'relative flex rounded-sm px-3 py-1 text-caption font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground phone:touch-area phone:py-1.5 short:touch-area short:py-0.5 slim:px-2.5';
const CURRENT_OPTION = 'bg-secondary text-highlight hover:text-highlight';

interface ViewBarProps {
  /** Nombre de las dos opciones para lectores de pantalla: qué cambia con ellas. */
  label: string;
  /** Dirección de la vista con el canal propio, y con otro. */
  paths: { own: string; other: string };
  /** En vez de las dos opciones, si no hay un canal propio al que pasar. */
  title?: string;
  /** Al lado de las opciones. */
  info?: ReactNode;
  /** Los botones de la vista. */
  children?: ReactNode;
}

/**
 * La franja de una vista que muestra el canal propio o el otro que la cuenta tiene abierto: pasa de
 * uno a otro, dice cuál es el otro y deja salir de él.
 */
export function ViewBar({ label, paths, title, info, children }: ViewBarProps) {
  const { pathname } = useLocation();
  const visit = useLive(state => state.visit.visit);
  const otherRef = useRef<HTMLAnchorElement>(null);
  const titleRef = useRef<HTMLParagraphElement>(null);
  const isOther = pathname === paths.other || pathname.startsWith(`${paths.other}/`);
  // Solo con ese canal a la vista: junto al propio no se sabría de cuál se sale.
  const canLeave = isOther && visit !== null;
  useRescueFocus(canLeave, () => otherRef.current ?? titleRef.current);

  const options = (
    <nav
      aria-label={label}
      className={cn(
        'flex gap-1 rounded-lg bg-well p-0.75',
        // Un nombre largo se corta; las opciones de siempre, nunca.
        visit ? 'min-w-0' : 'shrink-0'
      )}
    >
      <ViewLink
        to={paths.own}
        aria-current={isOther ? undefined : 'page'}
        className={cn(OPTION, 'shrink-0', !isOther && CURRENT_OPTION)}
      >
        Mi canal
      </ViewLink>
      <ViewLink
        ref={otherRef}
        to={paths.other}
        aria-current={isOther ? 'page' : undefined}
        className={cn(OPTION, 'min-w-0', isOther && CURRENT_OPTION)}
      >
        {visit ? (
          <span className="truncate">
            <span className="sr-only">Otro canal: </span>
            {visit.display_name}
          </span>
        ) : (
          'Otro canal'
        )}
      </ViewLink>
    </nav>
  );

  return (
    <ViewStrip
      start={
        <>
          {title ? (
            <p ref={titleRef} tabIndex={-1}>
              {title}
            </p>
          ) : (
            options
          )}
          {info}
        </>
      }
    >
      {canLeave && <LeaveButton />}
      {children}
    </ViewStrip>
  );
}
