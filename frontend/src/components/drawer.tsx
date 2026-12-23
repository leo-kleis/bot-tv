import { X } from 'lucide-react';
import type { ReactNode } from 'react';

import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { keepOpenOnToast } from '@/lib/toast-area';
import { cn } from '@/lib/utils';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Línea bajo el título. */
  description?: ReactNode;
  /** Junto al título: un enlace, un aviso. */
  titleExtra?: ReactNode;
  /** Nombre del botón de cerrar: "Cerrar perfil". */
  closeLabel: string;
  /** `narrow`: lista angosta junto a la vista. */
  size?: 'default' | 'narrow';
  children: ReactNode;
}

/**
 * Panel lateral de la app. Se cierra con su botón, Escape, el botón atrás o tocando fuera, y
 * devuelve el foco a donde estaba. El contenido se desplaza por dentro (`flex-1 overflow-y-auto`).
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  titleExtra,
  closeLabel,
  size = 'default',
  children,
}: DrawerProps) {
  useBackToClose(open, onClose);
  const isNarrow = size === 'narrow';

  return (
    <Sheet open={open} onOpenChange={isOpen => !isOpen && onClose()}>
      <SheetContent
        size={size}
        onInteractOutside={keepOpenOnToast}
        onOpenAutoFocus={event => {
          // El foco va al panel, que se anuncia con su título. En el botón de cerrar abriría su
          // tooltip, y el primer Escape cerraría solo eso.
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus({ preventScroll: true });
          }
        }}
        {...(!description && { 'aria-describedby': undefined })}
      >
        <SheetHeader
          className={cn(
            'shrink-0 flex-row items-center gap-3 border-b short:px-3 short:py-1.5',
            isNarrow ? 'h-10 border-line-soft px-4 py-0 short:h-8' : 'bg-secondary px-4 py-3.5'
          )}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <SheetTitle
                className={cn(
                  'min-w-0 wrap-anywhere',
                  isNarrow ? 'text-label text-muted-foreground' : 'text-h3 font-bold'
                )}
              >
                {title}
              </SheetTitle>
              {titleExtra}
            </div>
            {description && (
              <SheetDescription asChild>
                <div className="text-micro">{description}</div>
              </SheetDescription>
            )}
          </div>
          <Tip label={closeLabel}>
            <SheetClose asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={closeLabel}
                className={cn(!isNarrow && 'phone:size-11')}
              >
                <X aria-hidden="true" />
              </Button>
            </SheetClose>
          </Tip>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}
