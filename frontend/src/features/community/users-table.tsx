import { ChevronDown, ChevronsUpDown, ChevronUp, Users } from 'lucide-react';

import type { ChannelUser, UsersSort } from '@/api/users';
import { EmptyState, ErrorState, LoadingState } from '@/components/view-states';
import { Tip } from '@/components/tip';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

import type { ListFilters } from './community-filters';
import { UserRow } from './user-row';

const SORT_COLUMNS: readonly { field: UsersSort; label: string; hint: string }[] = [
  { field: 'username', label: 'Usuario', hint: 'Ordenar por nombre' },
  { field: 'role', label: 'Roles', hint: 'Ordenar por rol: moderador, VIP, suscriptor y bot' },
  {
    field: 'follow_date',
    label: 'Estado de seguimiento',
    hint: 'Ordenar por fecha de seguimiento',
  },
];

const HEAD =
  'bg-background/85 px-4 py-3 text-caption font-semibold text-muted-foreground select-none';

interface SortHeadProps {
  column: (typeof SORT_COLUMNS)[number];
  filters: ListFilters;
  onSort: (field: UsersSort) => void;
}

/** El `th` lleva `aria-sort`; dentro hay un botón de verdad para usarlo con teclado. */
function SortHead({ column, filters, onSort }: SortHeadProps) {
  const isSorted = filters.sortBy === column.field;
  const Icon = !isSorted ? ChevronsUpDown : filters.sortOrder === 'asc' ? ChevronUp : ChevronDown;
  const ariaSort = !isSorted ? 'none' : filters.sortOrder === 'asc' ? 'ascending' : 'descending';

  return (
    <TableHead scope="col" aria-sort={ariaSort} className={HEAD}>
      <Tip label={column.hint}>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 hover:text-highlight"
          onClick={() => onSort(column.field)}
        >
          {column.label}
          <Icon aria-hidden="true" className={cn('size-3', !isSorted && 'opacity-30')} />
        </button>
      </Tip>
    </TableHead>
  );
}

interface UsersTableProps {
  users: readonly ChannelUser[] | undefined;
  filters: ListFilters;
  isPending: boolean;
  /** Se ve la página anterior mientras llega la nueva. */
  isRefreshing: boolean;
  error: Error | null;
  /** Hay una barra de paginación pegada abajo. */
  hasPagination: boolean;
  onSort: (field: UsersSort) => void;
  onRetry: () => void;
  onOpenProfile: (user: ChannelUser) => void;
  /** Son de un canal ajeno. */
  isOther: boolean;
}

function TableBodyContent({ users, filters, onSort, onOpenProfile, isOther }: UsersTableProps) {
  if (!users || users.length === 0) {
    return (
      <EmptyState icon={Users} className="min-h-40">
        No se encontraron usuarios con los filtros seleccionados.
      </EmptyState>
    );
  }
  return (
    <Table
      scrollLabel="Usuarios y seguidores"
      className="text-[13.5px] wrap-anywhere @max-[680px]:block"
    >
      <TableHeader className="@max-[680px]:hidden">
        <TableRow className="border-line-soft hover:bg-transparent">
          {SORT_COLUMNS.map(column => (
            <SortHead key={column.field} column={column} filters={filters} onSort={onSort} />
          ))}
          <TableHead scope="col" className={cn(HEAD, 'w-25 text-center')}>
            Acción
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="@max-[680px]:block">
        {users.map(user => (
          <UserRow
            key={user.user_id ?? user.username}
            user={user}
            onOpenProfile={onOpenProfile}
            isOther={isOther}
          />
        ))}
      </TableBody>
    </Table>
  );
}

export function UsersTable(props: UsersTableProps) {
  const { isPending, isRefreshing, error, hasPagination, onRetry } = props;

  return (
    <div
      className={cn(
        '@container relative min-h-130 rounded-lg border border-line-soft bg-panel @max-[680px]:min-h-0 short:min-h-0',
        hasPagination && 'rounded-b-none border-b-0'
      )}
    >
      {isRefreshing && (
        <div
          role="status"
          className="absolute inset-0 z-5 flex items-center justify-center gap-3 bg-background/78 text-body"
        >
          <Spinner role="presentation" aria-hidden="true" className="size-4 text-ring" />
          Cargando usuarios...
        </div>
      )}
      {error ? (
        <div className="p-4">
          <ErrorState message={error.message} onRetry={onRetry} />
        </div>
      ) : isPending ? (
        <LoadingState className="min-h-40">Cargando usuarios...</LoadingState>
      ) : (
        <div className={cn('transition-opacity', isRefreshing && 'pointer-events-none opacity-35')}>
          <TableBodyContent {...props} />
        </div>
      )}
    </div>
  );
}
