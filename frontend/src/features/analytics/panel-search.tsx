import { Search } from 'lucide-react';

import { Input } from '@/components/ui/input';

interface PanelSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Nombre del campo para lectores de pantalla. */
  label: string;
}

/** Campo de búsqueda bajo la cabecera de un panel lateral. */
export function PanelSearch({ value, onChange, placeholder, label }: PanelSearchProps) {
  return (
    <div className="shrink-0 border-b border-line-soft bg-panel px-3.5 py-2.5 short:py-1.5">
      <div className="relative flex items-center">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 size-3.5 text-muted-foreground"
        />
        <Input
          type="text"
          value={value}
          onChange={event => onChange(event.target.value)}
          placeholder={placeholder}
          aria-label={label}
          className="h-9 py-2 pr-3 pl-9 text-body-sm short:h-8"
        />
      </div>
    </div>
  );
}
