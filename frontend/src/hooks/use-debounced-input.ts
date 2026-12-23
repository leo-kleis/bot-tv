import { useEffect, useState } from 'react';

/**
 * Texto de un campo de búsqueda: `input` se ve al escribir y `applied` se pone `delayMs` después
 * de la última tecla. `apply` lo aplica al instante (Enter, "Limpiar").
 */
export function useDebouncedInput(delayMs: number) {
  const [input, setInput] = useState('');
  const [applied, setApplied] = useState('');

  useEffect(() => {
    if (input === applied) return;
    const timer = setTimeout(() => setApplied(input), delayMs);
    return () => clearTimeout(timer);
  }, [input, applied, delayMs]);

  function apply(value: string = input): void {
    setInput(value);
    setApplied(value);
  }

  return { input, applied, setInput, apply };
}
