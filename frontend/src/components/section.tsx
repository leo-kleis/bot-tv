import type { ComponentProps, ReactNode, Ref } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Una sección de ajustes: título, lo que se puede hacer con todo y sus líneas. */
export function Section({
  title,
  headingRef,
  extra,
  children,
}: {
  title: string;
  /** Para llevar ahí el foco cuando desaparece la línea o el botón que lo tenía. */
  headingRef?: Ref<HTMLHeadingElement>;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-3 border-b py-6 first:pt-0 last:border-b-0 last:pb-0 short:gap-2 short:py-4">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 short:min-h-0">
        <h2 ref={headingRef} tabIndex={-1} className="text-h3 font-bold outline-none">
          {title}
        </h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

/** Una línea: qué es, su valor y lo que se puede hacer con ella. */
export function SettingLine({
  icon,
  title,
  value,
  children,
}: {
  icon?: ReactNode;
  title: ReactNode;
  value?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 border-t border-line-soft py-3.5 first:border-t-0 first:pt-1 last:pb-0">
      {icon && (
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-lg bg-foreground/5 text-soft-foreground [&_svg]:size-4.5"
        >
          {icon}
        </span>
      )}
      <div className="min-w-36 flex-1">
        <p className="text-body font-semibold wrap-anywhere">{title}</p>
        {value && <p className="text-body-sm wrap-anywhere text-muted-foreground">{value}</p>}
      </div>
      {children && <div className="ml-auto flex flex-wrap justify-end gap-2">{children}</div>}
    </div>
  );
}

/** Botón de una línea o de su sección. */
export function LineButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button className={cn('min-h-9 px-3.5 text-body-sm phone:min-h-11', className)} {...props} />
  );
}
