import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Download, ScrollText, ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import {
  accountsQuery,
  ACTIVITY_KEY,
  type ActivityFilter,
  activityQuery,
  type ActivityRow,
  ALERTS_KEY,
  type AuditCheck,
  exportActivity,
  verifyAudit,
} from '@/api/admin';
import { LineButton } from '@/components/section';
import { SelectField } from '@/components/select-field';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingState } from '@/components/view-states';
import { useDebouncedInput } from '@/hooks/use-debounced-input';
import { saveFile } from '@/lib/download';
import { formatDate, formatDay, formatNumber, formatTimeWithSeconds } from '@/lib/format';
import { cn } from '@/lib/utils';
import { notify } from '@/live';

import { ActivityDetail } from './activity-detail';
import { CELL, Filters, HEAD, Outcome, SearchField } from './pieces';

const EXPORT_FILE = 'bot-tv-actividad.csv';
const SEARCH_DELAY_MS = 350;
const ANY = 'any';
/** Filas de la auditoría sin cuenta: quien todavía no entra, y el servidor. */
const NOBODY = '0';
const OUTCOME_OPTIONS = [
  { value: ANY, label: 'Cualquier resultado' },
  { value: 'done', label: 'Hecho' },
  { value: 'refused', label: 'Rechazado o con error' },
] as const;

/** Qué se encontró, para quien no sabe cómo funciona por dentro. */
function describeProblem(check: NonNullable<AuditCheck>): string {
  const row = check.row_id === null ? '' : ` desde el registro ${formatNumber(check.row_id)}`;
  switch (check.problem) {
    case 'changed':
      return `Alguien cambió la base${row}.`;
    case 'missing':
      return `Faltan registros${row}: alguien los borró de la base.`;
    case 'newest_missing':
      return `La base no tiene los mismos registros que su copia${row}. Pasa al restaurar un respaldo antiguo: si no lo hiciste, alguien los borró.`;
    default:
      return 'Alguien cambió hasta dónde se había borrado por antigüedad.';
  }
}

/** Si nadie alteró la auditoría, y cuándo se comprobó. */
function AuditHealth({ check, isLoading }: { check: AuditCheck; isLoading: boolean }) {
  const queryClient = useQueryClient();
  const verify = useMutation({
    mutationFn: verifyAudit,
    onSuccess: result => {
      if (result && !result.problem) {
        notify.success(`Auditoría íntegra: ${formatNumber(result.checked)} registros comprobados.`);
      }
      void queryClient.invalidateQueries({ queryKey: ACTIVITY_KEY });
      void queryClient.invalidateQueries({ queryKey: ALERTS_KEY });
    },
    onError: error => notify.error(error.message),
  });
  let Icon = ShieldQuestion;
  let tone = 'text-muted-foreground';
  let title = isLoading ? 'Cargando...' : 'Auditoría sin comprobar todavía';
  if (check) {
    Icon = check.problem ? ShieldAlert : ShieldCheck;
    tone = check.problem ? 'text-destructive' : 'text-success';
    title = check.problem ? 'La auditoría no está íntegra' : 'Auditoría íntegra';
  }
  return (
    <>
      <p className="flex min-w-60 flex-1 items-start gap-2 text-body-sm">
        <Icon aria-hidden="true" className={cn('size-4.5 shrink-0', tone)} />
        <span>
          <strong>{title}</strong>{' '}
          {check && (
            <span className="text-muted-foreground">
              ·{' '}
              {check.problem
                ? describeProblem(check)
                : `${formatNumber(check.checked)} registros, comprobados el ${formatDate(check.at)}`}
            </span>
          )}
        </span>
      </p>
      <LineButton variant="secondary" blocked={verify.isPending} onClick={() => verify.mutate()}>
        {verify.isPending ? 'Comprobando...' : 'Comprobar'}
      </LineButton>
    </>
  );
}

function ActivityTable({
  rows,
  onOpen,
}: {
  rows: readonly ActivityRow[];
  onOpen: (row: ActivityRow) => void;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className={HEAD}>Fecha</TableHead>
          <TableHead className={HEAD}>Cuenta</TableHead>
          <TableHead className={cn(HEAD, 'phone:hidden tablet:hidden short:hidden')}>
            Acción
          </TableHead>
          <TableHead className={cn(HEAD, 'phone:hidden')}>Resultado</TableHead>
          <TableHead className={cn(HEAD, 'phone:hidden tablet:hidden short:hidden')}>
            Desde
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(row => (
          <TableRow key={row.id} className="cursor-pointer" onClick={() => onOpen(row)}>
            <TableCell className={cn(CELL, 'whitespace-nowrap tabular-nums phone:w-24')}>
              <button
                type="button"
                className="rounded-sm text-left hover:text-highlight"
                aria-label={`Detalle: ${row.who}, ${row.label}, ${formatDate(row.at)}`}
              >
                {formatDay(row.at)} <br className="hidden phone:block" />
                {formatTimeWithSeconds(row.at)}
              </button>
            </TableCell>
            <TableCell className={cn(CELL, 'wrap-anywhere')}>
              <span className="font-semibold">{row.who}</span>
              <span className="hidden text-muted-foreground phone:block tablet:block short:block">
                {row.label}
                {row.target && `: ${row.target}`}
              </span>
              <span className="hidden phone:block">
                <Outcome outcome={row.outcome} />
              </span>
            </TableCell>
            <TableCell
              className={cn(CELL, 'wrap-anywhere phone:hidden tablet:hidden short:hidden')}
            >
              {row.label} <span className="text-muted-foreground">{row.target}</span>
            </TableCell>
            <TableCell className={cn(CELL, 'phone:hidden')}>
              <Outcome outcome={row.outcome} />
            </TableCell>
            <TableCell
              className={cn(CELL, 'text-muted-foreground phone:hidden tablet:hidden short:hidden')}
            >
              {row.device}
              <br />
              {row.address}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Todo lo que hizo cada cuenta. Nada se edita ni se borra. */
export function ActivitySection() {
  // En la dirección, para llegar desde la ficha de una cuenta y volver con el botón atrás.
  const [params, setParams] = useSearchParams();
  const account = params.get('cuenta') ?? ANY;
  const search = useDebouncedInput(SEARCH_DELAY_MS);
  const [group, setGroup] = useState(ANY);
  const [outcome, setOutcome] = useState<(typeof OUTCOME_OPTIONS)[number]['value']>(ANY);
  const [opened, setOpened] = useState<ActivityRow | null>(null);

  const filter: ActivityFilter = {
    text: search.applied.trim(),
    account: account === ANY ? '' : account,
    group: group === ANY ? '' : group,
    outcome: outcome === ANY ? '' : outcome,
  };
  const accounts = useQuery(accountsQuery());
  const query = useInfiniteQuery({ ...activityQuery(filter), placeholderData: keepPreviousData });
  const download = useMutation({
    mutationFn: () => exportActivity(filter),
    onSuccess: file => {
      saveFile(file, EXPORT_FILE);
      notify.success('Descargamos la actividad que muestran los filtros.');
    },
    onError: error => notify.error(error.message),
  });

  const first = query.data?.pages[0];
  const rows = query.data?.pages.flatMap(page => page.rows) ?? [];
  const total = first?.total ?? null;

  function chooseAccount(next: string): void {
    setParams(next === ANY ? {} : { cuenta: next }, { replace: true });
  }

  return (
    <>
      <h2 className="sr-only">Actividad</h2>
      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2.5">
        <AuditHealth check={first?.check ?? null} isLoading={!first} />
        <LineButton
          variant="secondary"
          blocked={download.isPending}
          onClick={() => download.mutate()}
        >
          <Download aria-hidden="true" />
          {download.isPending ? 'Preparando...' : 'Exportar'}
        </LineButton>
      </div>
      <Filters>
        <SearchField
          label="Buscar en la actividad"
          placeholder="Acción, persona o dirección"
          value={search.input}
          onChange={search.setInput}
        />
        <SelectField
          className="w-44 phone:w-full"
          label="Cuenta"
          value={account}
          onValueChange={chooseAccount}
          options={[
            { value: ANY, label: 'Todas las cuentas' },
            ...(accounts.data ?? []).map(item => ({
              value: String(item.number),
              label: item.name,
            })),
            { value: NOBODY, label: 'Sin cuenta' },
          ]}
        />
        <SelectField
          className="w-44 phone:w-full"
          label="Grupo"
          value={group}
          onValueChange={setGroup}
          options={[
            { value: ANY, label: 'Todos los grupos' },
            ...(first?.groups ?? []).map(item => ({ value: item.id, label: item.name })),
          ]}
        />
        <SelectField
          className="w-48 phone:col-span-2 phone:w-full"
          label="Resultado"
          value={outcome}
          onValueChange={setOutcome}
          options={OUTCOME_OPTIONS}
        />
      </Filters>
      {query.error && (
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      )}
      {query.isPending && <LoadingState>Cargando la actividad...</LoadingState>}
      {first && rows.length === 0 && (
        <EmptyState icon={ScrollText}>Nada coincide con los filtros.</EmptyState>
      )}
      {rows.length > 0 && (
        <>
          <ActivityTable rows={rows} onOpen={setOpened} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-caption text-muted-foreground">
              {formatNumber(rows.length)}
              {total !== null && ` de ${formatNumber(total)}`}
              {total === null && query.hasNextPage && ', y hay más'}
            </p>
            {query.hasNextPage && (
              <LineButton
                variant="secondary"
                blocked={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {query.isFetchingNextPage ? 'Cargando...' : 'Ver anteriores'}
              </LineButton>
            )}
          </div>
        </>
      )}
      <ActivityDetail row={opened} onClose={() => setOpened(null)} onSeeAccount={chooseAccount} />
    </>
  );
}
