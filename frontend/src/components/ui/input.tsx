import type * as React from 'react';
import { cn } from '@/lib/utils';

// El navegador pinta de amarillo lo que llena solo, y no deja cambiar ese fondo: se tapa con
// una sombra por dentro.
const AUTOFILL =
  'autofill:shadow-[inset_0_0_0_100px_var(--background)] autofill:[-webkit-text-fill-color:var(--foreground)]';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-11 w-full min-w-0 rounded-lg border border-line bg-well px-4 py-2 text-body shadow-well transition-colors file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-body file:font-medium file:text-foreground placeholder:text-muted-foreground focus:border-ring focus:bg-secondary/70 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50 aria-invalid:border-destructive',
        AUTOFILL,
        className
      )}
      {...props}
    />
  );
}

export { Input };
