import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { type KeyboardEvent, type Ref, useId, useRef, useState } from 'react';

import { categoriesQuery, type StreamCategory } from '@/api/stream';
import { Input } from '@/components/ui/input';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { Spinner } from '@/components/ui/spinner';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { useDebouncedInput } from '@/hooks/use-debounced-input';
import { cn } from '@/lib/utils';

import { CategoryArt } from './category-art';

const SEARCH_DELAY_MS = 500;

interface CategorySearchProps {
  id: string;
  placeholder: string;
  disabled: boolean;
  inputRef: Ref<HTMLInputElement>;
  /** Elemento de la ventana donde se dibuja la lista. */
  listContainer: HTMLElement | null;
  onSelect: (category: StreamCategory) => void;
}

/** Busca categorías en Twitch mientras se escribe. El foco se queda en el campo (WAI-ARIA combobox). */
export function CategorySearch({
  id,
  placeholder,
  disabled,
  inputRef,
  listContainer,
  onSelect,
}: CategorySearchProps) {
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const { input: text, applied, setInput: setText, apply } = useDebouncedInput(SEARCH_DELAY_MS);
  const [isDismissed, setIsDismissed] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  const query = applied.trim();
  // Los resultados anteriores siguen a la vista hasta que llegan los nuevos.
  const search = useQuery({ ...categoriesQuery(query), placeholderData: keepPreviousData });
  const isSearching = text.trim() !== '' && query !== '';
  const results = isSearching ? (search.data ?? []) : [];
  const isOpen = results.length > 0 && !isDismissed;
  const activeIndex = results.findIndex(category => category.id === activeId);

  function close(): void {
    setIsDismissed(true);
    setActiveId(null);
  }
  useBackToClose(isOpen, close);

  function select(category: StreamCategory): void {
    apply('');
    close();
    onSelect(category);
  }

  function moveTo(index: number): void {
    const category = results.at(index % results.length);
    if (!category) return;
    setIsDismissed(false);
    setActiveId(category.id);
    document.getElementById(`${listId}-${category.id}`)?.scrollIntoView({ block: 'nearest' });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter') {
      // Enter elige de la lista; nunca guarda la ventana desde el buscador.
      event.preventDefault();
      const active = results[activeIndex];
      if (isOpen && active) select(active);
      return;
    }
    if (results.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveTo(activeIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveTo(activeIndex <= 0 ? -1 : activeIndex - 1);
    }
  }

  let message = '';
  if (isSearching && search.isError) {
    message = 'No se pudo buscar en Twitch. Inténtalo de nuevo.';
  } else if (isSearching && !search.isFetching && search.data?.length === 0) {
    message = `Sin resultados para "${query}".`;
  }

  return (
    <Popover open={isOpen} onOpenChange={open => !open && close()}>
      <PopoverAnchor asChild>
        <div ref={boxRef} className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={isOpen ? listId : undefined}
            aria-activedescendant={isOpen && activeId ? `${listId}-${activeId}` : undefined}
            className="px-9"
            placeholder={placeholder}
            value={text}
            disabled={disabled}
            onChange={event => {
              setText(event.target.value);
              setIsDismissed(false);
            }}
            onFocus={() => setIsDismissed(false)}
            onKeyDown={handleKeyDown}
          />
          {isSearching && search.isFetching && (
            <Spinner
              aria-hidden="true"
              className="absolute top-1/2 right-3 -mt-2 size-4 text-highlight"
            />
          )}
        </div>
      </PopoverAnchor>
      <p role="status" className="text-caption text-muted-foreground empty:hidden">
        {message}
      </p>
      <PopoverContent
        container={listContainer}
        id={listId}
        role="listbox"
        aria-label="Categorías disponibles"
        align="start"
        sideOffset={6}
        collisionPadding={8}
        className="max-h-[min(220px,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) gap-0 overflow-y-auto rounded-lg border-ring/35 bg-secondary p-1"
        onOpenAutoFocus={event => event.preventDefault()}
        onInteractOutside={event => {
          // El campo y su lista son un solo control: tocar el campo no la cierra.
          if (event.target instanceof Node && boxRef.current?.contains(event.target)) {
            event.preventDefault();
          }
        }}
      >
        {results.map((category, index) => (
          <div
            key={category.id}
            id={`${listId}-${category.id}`}
            role="option"
            aria-selected={index === activeIndex}
            className={cn(
              'flex min-w-0 shrink-0 cursor-pointer items-center gap-3 rounded-sm border border-transparent px-2.5 py-2',
              index === activeIndex && 'border-ring bg-ring/24'
            )}
            onMouseEnter={() => setActiveId(category.id)}
            onMouseDown={event => event.preventDefault()}
            onClick={() => select(category)}
          >
            <CategoryArt category={category} size="row" />
            <span className="truncate text-body-sm font-semibold">{category.name}</span>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
