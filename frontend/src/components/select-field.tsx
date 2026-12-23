import type { ReactNode } from 'react';
import { useState } from 'react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { cn } from '@/lib/utils';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectFieldProps<T extends string> {
  options: readonly SelectOption<T>[];
  /** Vacío mientras no hay nada elegido: se muestra `placeholder`. */
  value: T | '';
  onValueChange: (value: T) => void;
  /** Nombre del campo cuando no tiene una etiqueta visible con `htmlFor`. */
  label?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  size?: 'default' | 'sm';
  className?: string;
  /** Va antes del valor: un punto de estado, un icono. */
  prefix?: ReactNode;
  /** Reemplaza el valor y la flecha: el botón pasa a ser solo esto. */
  trigger?: ReactNode;
}

/** Elegir una opción de una lista corta. */
export function SelectField<T extends string>({
  options,
  value,
  onValueChange,
  label,
  id,
  placeholder = 'Seleccionar...',
  disabled,
  size = 'default',
  className,
  prefix,
  trigger,
}: SelectFieldProps<T>) {
  const [open, setOpen] = useState(false);
  useBackToClose(open, () => setOpen(false));

  return (
    <Select
      open={open}
      onOpenChange={setOpen}
      value={value}
      disabled={disabled}
      onValueChange={next => {
        const option = options.find(item => item.value === next);
        if (option) onValueChange(option.value);
      }}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        size={size}
        showIcon={!trigger}
        className={cn('min-w-0', className)}
      >
        {trigger ?? (
          <span className="flex min-w-0 flex-1 items-center gap-2 text-left">
            {prefix}
            <SelectValue placeholder={placeholder} />
          </span>
        )}
      </SelectTrigger>
      <SelectContent
        position="popper"
        align="start"
        sideOffset={6}
        collisionPadding={8}
        className="max-h-60 max-w-[min(300px,calc(100vw-24px))] min-w-(--radix-select-trigger-width)"
      >
        {options.map(option => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
