import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { getPageNumbers } from './page-numbers';

interface PaginationProps {
  page: number;
  totalPages: number;
  totalUsers: number;
  shownUsers: number;
  onPageChange: (page: number) => void;
}

// Las barras y botones se achican por debajo de 720 px de ancho (pantallas angostas).
const NARROW_BUTTON = '@max-[720px]:min-w-7 @max-[720px]:px-2 @max-[720px]:text-micro';

export function Pagination({
  page,
  totalPages,
  totalUsers,
  shownUsers,
  onPageChange,
}: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label="Paginación de usuarios"
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-b-lg border border-t-0 border-line-soft bg-secondary p-4 @max-[720px]:flex-col @max-[720px]:px-2 @max-[720px]:py-3 @max-[720px]:text-center short:gap-2 short:px-3 short:py-2"
    >
      <p
        role="status"
        className="text-body-sm text-muted-foreground @max-[720px]:text-[11.5px] short:text-micro"
      >
        Mostrando {shownUsers} usuarios de {totalUsers} encontrados
      </p>
      <div className="flex items-center gap-3 @max-[720px]:w-full @max-[720px]:flex-wrap @max-[720px]:justify-center @max-[720px]:gap-1.5 short:gap-1.5">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className={NARROW_BUTTON}
          disabled={page === 1}
          aria-label="Página anterior"
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          <ChevronLeft aria-hidden="true" />
          Anterior
        </Button>
        <span className="flex items-center gap-1.5 select-none @max-[720px]:flex-wrap @max-[720px]:justify-center @max-[720px]:gap-1">
          {getPageNumbers(page, totalPages).map((item, index) =>
            item === 'ellipsis' ? (
              <span
                key={`ellipsis-${index}`}
                aria-hidden="true"
                className="px-1 text-body-sm text-muted-foreground"
              >
                ...
              </span>
            ) : (
              <Button
                key={item}
                type="button"
                variant={item === page ? 'default' : 'secondary'}
                size="sm"
                className={cn('min-w-8 px-1', NARROW_BUTTON)}
                aria-label={`Página ${item}`}
                aria-current={item === page ? 'page' : undefined}
                onClick={() => onPageChange(item)}
              >
                {item}
              </Button>
            )
          )}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className={NARROW_BUTTON}
          disabled={page === totalPages}
          aria-label="Página siguiente"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
        >
          Siguiente
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
