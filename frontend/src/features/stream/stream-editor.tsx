import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, TriangleAlert, X } from 'lucide-react';
import { type RefObject, useId, useRef, useState } from 'react';

import {
  categoriesQuery,
  type StreamCategory,
  UNSET_CATEGORY_ID,
  updateStreamInfo,
} from '@/api/stream';
import { Tip } from '@/components/tip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { keepOpenOnToast } from '@/lib/toast-area';
import { dispatch, useLive } from '@/live';

import { CategoryArt } from './category-art';
import { CategorySearch } from './category-search';

const MAX_TITLE_LENGTH = 140;

/** La categoría en vivo llega solo con su nombre: Twitch da el identificador y la portada. */
function useLiveCategory(): StreamCategory | null {
  const name = useLive(state => state.stream.category);
  const { data } = useQuery(categoriesQuery(name));
  if (!name) return null;
  const match = data?.find(category => category.name.toLowerCase() === name.toLowerCase());
  return match ?? { id: '', name, box_art_url: '' };
}

function CategoryCard({
  category,
  disabled,
  onRemove,
}: {
  category: StreamCategory;
  disabled: boolean;
  onRemove: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3.5 rounded-lg border border-line bg-secondary/50 px-3.5 py-2.5 transition-colors hover:border-ring/35">
      <CategoryArt category={category} size="card" />
      <span className="min-w-0 flex-1 truncate text-h3 font-bold">{category.name}</span>
      <Tip label="Quitar categoría">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Quitar categoría"
          disabled={disabled}
          onClick={onRemove}
        >
          <X aria-hidden="true" />
        </Button>
      </Tip>
    </div>
  );
}

interface EditorFormProps {
  titleRef: RefObject<HTMLInputElement | null>;
  listContainer: HTMLElement | null;
  onClose: () => void;
}

/** Aparte de la ventana para que lo editado se descarte al cerrarla. */
function EditorForm({ titleRef, listContainer, onClose }: EditorFormProps) {
  const titleId = useId();
  const searchId = useId();
  const searchRef = useRef<HTMLInputElement>(null);

  // null: sin editar. Así, los datos del canal que llegan tarde no pisan lo que la persona cambió.
  const [editedTitle, setEditedTitle] = useState<string | null>(null);
  const [edited, setEdited] = useState<{ category: StreamCategory | null } | null>(null);
  const liveTitle = useLive(state => state.stream.title);
  const liveCategory = useLiveCategory();
  const title = editedTitle ?? liveTitle;
  const category = edited ? edited.category : liveCategory;

  const save = useMutation({
    mutationFn: updateStreamInfo,
    onSuccess: () => {
      dispatch({ type: 'stream/saved', title: title.trim(), category: category?.name ?? '' });
      onClose();
    },
  });
  const canSave = title.trim() !== '' && title.length <= MAX_TITLE_LENGTH;

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={event => {
        event.preventDefault();
        if (!canSave || save.isPending) return;
        save.mutate({
          title,
          ...(edited && { categoryId: edited.category?.id ?? UNSET_CATEGORY_ID }),
        });
      }}
    >
      <div className="flex min-h-0 flex-col gap-4.5 overflow-y-auto px-5.5 py-5 phone:gap-3 phone:px-3 phone:py-3.5 short:gap-2.5 short:px-3.5 short:py-2.5">
        {save.isError && (
          <Alert variant="destructive" className="shrink-0 px-3.5 py-2.5">
            <TriangleAlert aria-hidden="true" />
            <AlertDescription className="text-body-sm">{save.error.message}</AlertDescription>
          </Alert>
        )}

        <div className="grid shrink-0 gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={titleId} className="text-label text-muted-foreground">
              Título del stream
            </Label>
            <span className="text-caption text-muted-foreground tabular-nums">
              {title.length} / {MAX_TITLE_LENGTH}
            </span>
          </div>
          <Input
            ref={titleRef}
            id={titleId}
            type="text"
            maxLength={MAX_TITLE_LENGTH}
            placeholder="Escribe el título de tu transmisión..."
            value={title}
            readOnly={save.isPending}
            onChange={event => setEditedTitle(event.target.value)}
          />
        </div>

        <div className="grid shrink-0 gap-2">
          <Label htmlFor={searchId} className="text-label text-muted-foreground">
            Categoría
          </Label>
          {category && (
            <CategoryCard
              category={category}
              disabled={save.isPending}
              onRemove={() => {
                setEdited({ category: null });
                // El botón desaparece: el foco pasa al buscador para no perderse.
                searchRef.current?.focus();
              }}
            />
          )}
          <CategorySearch
            id={searchId}
            inputRef={searchRef}
            listContainer={listContainer}
            placeholder={
              category
                ? 'Buscar otra categoría en Twitch...'
                : 'Buscar categoría o juego en Twitch...'
            }
            disabled={save.isPending}
            onSelect={selected => setEdited({ category: selected })}
          />
        </div>
      </div>

      <DialogFooter className="shrink-0">
        <Button variant="secondary" disabled={save.isPending} onClick={onClose}>
          Cancelar
        </Button>
        {/* Guardando no se deshabilita: perdería el foco justo cuando puede llegar un error. */}
        <Button type="submit" disabled={!canSave} blocked={save.isPending}>
          {save.isPending ? <Spinner aria-hidden="true" /> : <Check aria-hidden="true" />}
          {save.isPending ? 'Guardando...' : 'Guardar cambios'}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Ventana para cambiar el título y la categoría del canal en Twitch. */
export function StreamEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const titleRef = useRef<HTMLInputElement>(null);
  const [listContainer, setListContainer] = useState<HTMLElement | null>(null);
  useBackToClose(open, onClose);

  return (
    <Dialog open={open} onOpenChange={isOpen => !isOpen && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        onInteractOutside={keepOpenOnToast}
        onOpenAutoFocus={event => {
          event.preventDefault();
          titleRef.current?.focus();
        }}
      >
        <DialogHeader className="shrink-0 pr-14">
          <DialogTitle>Editar información del stream</DialogTitle>
        </DialogHeader>
        <EditorForm titleRef={titleRef} listContainer={listContainer} onClose={onClose} />
        <div ref={setListContainer} />
      </DialogContent>
    </Dialog>
  );
}
