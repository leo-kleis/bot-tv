import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Slot } from 'radix-ui';

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center border font-bold whitespace-nowrap transition-[transform,background-color,border-color,color,box-shadow] duration-150 select-none active:not-disabled:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:shadow-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        /** La acción principal: una por vista. */
        default:
          'border-ring bg-primary-fill text-primary-foreground shadow-primary not-disabled:hover:border-highlight not-disabled:hover:shadow-primary-hover',
        outline:
          'border-line bg-raised text-soft-foreground shadow-raised not-disabled:hover:border-ring not-disabled:hover:bg-raised-hover not-disabled:hover:text-foreground not-disabled:hover:shadow-raised-hover',
        secondary:
          'border-border bg-secondary text-secondary-foreground shadow-raised not-disabled:hover:border-ring not-disabled:hover:bg-accent not-disabled:hover:text-foreground',
        destructive:
          'border-danger-fill/30 bg-linear-to-b from-danger-fill/20 to-danger-fill/8 text-destructive shadow-raised not-disabled:hover:border-destructive not-disabled:hover:from-danger-fill/30 not-disabled:hover:to-danger-fill/15',
        /** Compacto, para las cabeceras de cada vista. */
        toolbar:
          'border-line-soft bg-secondary text-soft-foreground not-disabled:not-aria-disabled:hover:border-ring not-disabled:not-aria-disabled:hover:bg-accent not-disabled:not-aria-disabled:hover:text-foreground aria-expanded:border-ring aria-expanded:bg-accent aria-expanded:text-foreground',
        ghost:
          'border-transparent text-muted-foreground not-disabled:hover:bg-accent not-disabled:hover:text-foreground',
      },
      size: {
        default: 'min-h-10.5 gap-2 rounded-lg px-4.5 py-2 text-body',
        sm: "min-h-7 gap-1.5 rounded-lg px-2.5 py-1 text-caption [&_svg:not([class*='size-'])]:size-3.5",
        xs: "min-h-6 gap-1.5 rounded-sm px-2.5 py-1 text-micro font-semibold [&_svg:not([class*='size-'])]:size-3.5",
        icon: 'size-9 rounded-sm',
        'icon-sm': 'size-7 rounded-sm',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  blocked = false,
  // Sin esto, un botón dentro de un formulario lo enviaría.
  type = 'button',
  onClick,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** No se puede usar ahora, pero sigue recibiendo el foco para explicar por qué en su tooltip. */
    blocked?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      {...(!asChild && { type })}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      aria-disabled={blocked || undefined}
      onClick={blocked ? event => event.preventDefault() : onClick}
      {...props}
    />
  );
}

export { Button, buttonVariants };
