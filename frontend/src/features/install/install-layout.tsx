import { Check } from 'lucide-react';
import type { ReactNode } from 'react';

import { Brand } from '@/components/brand';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const CODE_STEP = 'Código del servidor';
const STEPS = [
  CODE_STEP,
  'Base de datos',
  'Tu cuenta',
  'Clave maestra',
  'Aplicación de Twitch',
  'Correo',
  'Tu canal',
];

function StepMark({
  number,
  isDone,
  isOpen,
}: {
  number: number;
  isDone: boolean;
  isOpen: boolean;
}) {
  return (
    <span
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full border border-line text-caption font-bold short:size-5 short:text-micro',
        isOpen && 'border-ring bg-ring/20 text-highlight',
        isDone && 'border-success/50 text-success'
      )}
    >
      {isDone ? <Check aria-label="Listo" className="size-3.5 short:size-3" /> : number}
    </span>
  );
}

interface InstallLayoutProps {
  /** Lugar del paso en la lista completa. */
  position: number;
  asksCode: boolean;
  children: ReactNode;
}

/** Los pasos a un lado, con su estado, y el actual al otro. En el teléfono, solo en cuál se va. */
export function InstallLayout({ position, asksCode, children }: InstallLayoutProps) {
  const steps = asksCode ? STEPS : STEPS.filter(name => name !== CODE_STEP);
  const current = Math.max(position - (STEPS.length - steps.length), 0);
  return (
    <TooltipProvider>
      <div className="h-dvh overflow-y-auto">
        <div className="grid min-h-full grid-cols-[minmax(0,5fr)_minmax(0,7fr)] phone:grid-cols-1 phone:grid-rows-[auto_1fr] short:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]">
          <header className="flex flex-col gap-10 border-r border-line-soft bg-panel p-10 phone:flex-row phone:items-center phone:justify-between phone:gap-3 phone:border-r-0 phone:border-b phone:px-5 phone:py-4 short:gap-4 short:p-5">
            <div className="phone:hidden short:hidden">
              <Brand isLarge />
            </div>
            <div className="hidden phone:block short:block">
              <Brand />
            </div>
            <p className="hidden text-body-sm text-muted-foreground phone:block">
              Paso {current + 1} de {steps.length}
            </p>
            <ol className="grid gap-4 phone:hidden short:gap-1.5">
              {steps.map((name, index) => (
                <li
                  key={name}
                  aria-current={index === current ? 'step' : undefined}
                  className={cn(
                    'flex items-center gap-3.5 text-h4 text-muted-foreground short:gap-2 short:text-body-sm',
                    index === current && 'text-foreground',
                    index < current && 'text-soft-foreground'
                  )}
                >
                  <StepMark
                    number={index + 1}
                    isDone={index < current}
                    isOpen={index === current}
                  />
                  {name}
                </li>
              ))}
            </ol>
          </header>
          <main className="grid place-items-center px-5 py-10 phone:items-start phone:py-8 short:py-5">
            <div className="w-full max-w-95">{children}</div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
