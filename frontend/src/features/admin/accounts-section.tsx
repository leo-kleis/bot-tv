import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { accountsQuery, type AdminAccount } from '@/api/admin';
import { LineButton } from '@/components/section';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { UserAvatar } from '@/components/user-avatar';
import { ErrorState, LoadingState } from '@/components/view-states';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

import { AccountDetail } from './account-detail';
import { describeLastSeen } from './describe';
import { InviteDialog } from './invite-dialog';
import { AccountState, CELL, HEAD } from './pieces';

function AccountsTable({
  accounts,
  onOpen,
}: {
  accounts: readonly AdminAccount[];
  onOpen: (number: number) => void;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className={HEAD}>Cuenta</TableHead>
          <TableHead className={cn(HEAD, 'phone:hidden')}>Canal</TableHead>
          <TableHead className={HEAD}>Estado</TableHead>
          <TableHead className={cn(HEAD, 'phone:hidden')}>Último acceso</TableHead>
          <TableHead className={cn(HEAD, 'text-right')}>
            <span className="phone:sr-only">Acciones </span>
            <span className="phone:capitalize">hoy</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {accounts.map(account => (
          <TableRow
            key={account.number}
            className="cursor-pointer"
            onClick={() => onOpen(account.number)}
          >
            <TableCell className={CELL}>
              <button
                type="button"
                className="flex min-w-0 items-center gap-2.5 rounded-sm text-left hover:text-highlight"
              >
                <UserAvatar
                  userId={account.twitch_id}
                  name={account.name}
                  color="var(--highlight)"
                />
                <span className="min-w-0">
                  <span className="block font-semibold wrap-anywhere">
                    {account.name}
                    {account.is_owner && (
                      <span className="font-normal text-muted-foreground"> · Administra</span>
                    )}
                  </span>
                  <span className="block text-caption wrap-anywhere text-muted-foreground">
                    {account.email}
                  </span>
                </span>
              </button>
            </TableCell>
            <TableCell className={cn(CELL, 'wrap-anywhere phone:hidden')}>
              {account.channel ?? <span className="text-muted-foreground">Sin canal</span>}
            </TableCell>
            <TableCell className={CELL}>
              <AccountState account={account} />
            </TableCell>
            <TableCell className={cn(CELL, 'tabular-nums phone:hidden')}>
              {describeLastSeen(account)}
            </TableCell>
            <TableCell className={cn(CELL, 'text-right tabular-nums')}>
              {formatNumber(account.today.actions)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function describeCount(accounts: readonly AdminAccount[]): string {
  const online = accounts.filter(account => account.is_online).length;
  const all = accounts.length === 1 ? '1 cuenta' : `${formatNumber(accounts.length)} cuentas`;
  return `${all}, ${online === 1 ? '1 conectada' : `${formatNumber(online)} conectadas`}`;
}

/** Quiénes usan este servidor. */
export function AccountsSection() {
  const { data: accounts, error, refetch } = useQuery(accountsQuery());
  // En la dirección: el correo de una alerta trae directo a la ficha.
  const [params, setParams] = useSearchParams();
  const [isInviting, setIsInviting] = useState(false);
  const opened = accounts?.find(account => String(account.number) === params.get('cuenta'));

  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!accounts) return <LoadingState>Cargando las cuentas...</LoadingState>;
  return (
    <>
      <h2 className="sr-only">Cuentas</h2>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-body-sm text-muted-foreground">{describeCount(accounts)}</p>
        <LineButton onClick={() => setIsInviting(true)}>Invitar</LineButton>
      </div>
      <AccountsTable
        accounts={accounts}
        onOpen={number => setParams({ cuenta: String(number) }, { replace: true })}
      />
      <AccountDetail
        number={opened?.number ?? null}
        onClose={() => setParams({}, { replace: true })}
      />
      <InviteDialog open={isInviting} onClose={() => setIsInviting(false)} />
    </>
  );
}
