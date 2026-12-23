import {
  CircleAlert,
  CircleCheck,
  Heart,
  HeartCrack,
  type LucideIcon,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { toastAreaProps } from '@/lib/toast-area';
import { cn } from '@/lib/utils';
import { dispatch, type Toast, type ToastKind, useLive } from '@/live';

const VISIBLE_MS = 6000;

interface ToastStyle {
  icon: LucideIcon;
  /** Lo que el color y el icono dicen, para lectores de pantalla. */
  label: string;
  tone: string;
  iconClass?: string;
}

const SUCCESS = 'border-success/40 [&>svg]:text-success';
const DANGER = 'border-destructive/40 [&>svg]:text-destructive';
const STYLES: Record<ToastKind, ToastStyle> = {
  error: { icon: CircleAlert, label: 'Error', tone: DANGER },
  warning: {
    icon: TriangleAlert,
    label: 'Aviso',
    tone: 'border-warning/40 [&>svg]:text-warning',
  },
  success: { icon: CircleCheck, label: 'Listo', tone: SUCCESS },
  moderation: { icon: CircleCheck, label: 'Listo', tone: SUCCESS },
  follower_new: { icon: Heart, label: 'Nuevo seguidor', tone: SUCCESS, iconClass: 'fill-current' },
  follower_lost: { icon: HeartCrack, label: 'Seguidor perdido', tone: DANGER },
};

function isFollowerNews(toast: Toast): boolean {
  return toast.kind === 'follower_new' || toast.kind === 'follower_lost';
}

function ToastCard({ toast }: { toast: Toast }) {
  const { id, kind, message } = toast;
  useEffect(() => {
    const timer = setTimeout(() => dispatch({ type: 'toast/removed', id }), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [id]);

  const { icon: Icon, label, tone, iconClass } = STYLES[kind];
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={cn(
        'pointer-events-auto flex min-h-11.5 max-w-[min(480px,100%)] animate-toast-in items-center gap-2.5 rounded-lg border bg-secondary py-1.5 pr-1.5 pl-3.5 shadow-lg',
        tone
      )}
    >
      <Icon aria-hidden="true" className={cn('size-4.5 shrink-0', iconClass)} />
      <p className="min-w-0 flex-1 text-[13.5px] font-medium wrap-anywhere text-foreground">
        <span className="sr-only">{label}: </span>
        {message}
      </p>
      <Tip label="Cerrar notificación">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Cerrar notificación"
          className="size-8"
          onClick={() => dispatch({ type: 'toast/removed', id })}
        >
          <X aria-hidden="true" />
        </Button>
      </Tip>
    </div>
  );
}

/**
 * Avisos sobre la cabecera, que es igual en todas las vistas. Se muestra uno: los demás esperan y
 * los fallos van primero. En Comunidad sobran los de seguidores, porque la vista ya los lista.
 */
export function Toaster({ hideFollowerNews }: { hideFollowerNews: boolean }) {
  const toasts = useLive(state => state.toasts);

  useEffect(() => {
    if (!hideFollowerNews) return;
    toasts.filter(isFollowerNews).forEach(({ id }) => dispatch({ type: 'toast/removed', id }));
  }, [hideFollowerNews, toasts]);

  const visible = hideFollowerNews ? toasts.filter(toast => !isFollowerNews(toast)) : toasts;
  const current = visible.find(toast => toast.kind === 'error') ?? visible[0];

  // El lugar existe siempre: un lector de pantalla solo anuncia cambios en zonas que ya conocía.
  // Va en el body para quedar sobre los paneles y ventanas, que también se dibujan ahí.
  return createPortal(
    <div
      {...toastAreaProps}
      role="region"
      aria-label="Notificaciones del sistema"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[max(4px,calc((var(--header-height)-46px)/2))] z-60 flex flex-col items-center px-3"
    >
      {current && <ToastCard key={current.id} toast={current} />}
    </div>,
    document.body
  );
}
