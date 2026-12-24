import { useMutation, useQuery } from '@tanstack/react-query';
import { LogOut, Settings, Shield } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';

import { sessionQuery, signOut } from '@/api/session';
import { Tip } from '@/components/tip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { UserAvatar } from '@/components/user-avatar';
import { leaveTo } from '@/lib/leave';
import { ENTRY_PATHS, PATHS, SETTINGS_PATHS, viewOf } from '@/lib/paths';
import { forgetReading } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { changeView } from '@/lib/view-change';
import { notify, useLive } from '@/live';

/** La cuenta con que se entró: Configuración y Cerrar sesión. */
export function AccountMenu() {
  const { data } = useQuery(sessionQuery());
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const view = viewOf(pathname);
  const isHere = view === PATHS.settings || view === PATHS.admin;
  const needsAttention = useLive(
    state => state.bot.state === 'stopped' || state.bot.state === 'failed'
  );
  const leave = useMutation({
    mutationFn: signOut,
    onSuccess: () => {
      forgetReading();
      leaveTo(ENTRY_PATHS.signIn);
    },
    onError: error => notify.error(`No se pudo cerrar la sesión: ${error.message}`),
  });
  const name = data?.account?.name ?? '';

  return (
    <DropdownMenu>
      <Tip label="Tu cuenta">
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={needsAttention ? 'Tu cuenta, el bot necesita atención' : 'Tu cuenta'}
            className={cn(
              'relative grid size-9 shrink-0 place-items-center rounded-full ring-ring/60 outline-offset-2 transition-shadow hover:ring-2',
              isHere && 'ring-2'
            )}
          >
            <UserAvatar
              userId={data?.twitch_id}
              name={name}
              color="var(--highlight)"
              className="size-8 text-body phone:size-8 phone:text-body short:size-7 short:text-body-sm"
            />
            {needsAttention && (
              <span
                aria-hidden="true"
                className="absolute top-0 right-0 size-2.75 rounded-full border-2 border-panel bg-warning"
              />
            )}
          </button>
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent align="end" className="min-w-56">
        <div className="px-3 py-2">
          <p className="text-body-sm font-bold wrap-anywhere">{name}</p>
          <p className="text-caption wrap-anywhere text-muted-foreground">{data?.account?.email}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            const path = needsAttention ? SETTINGS_PATHS.twitch : SETTINGS_PATHS.account;
            if (pathname !== path) changeView(() => void navigate(path));
          }}
        >
          <Settings aria-hidden="true" />
          Configuración
          {needsAttention && (
            <span className="ml-auto text-caption text-warning">Necesita atención</span>
          )}
        </DropdownMenuItem>
        {data?.account?.is_owner && (
          <DropdownMenuItem
            onSelect={() => {
              if (viewOf(pathname) !== PATHS.admin) changeView(() => void navigate(PATHS.admin));
            }}
          >
            <Shield aria-hidden="true" />
            Administración
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={leave.isPending} onSelect={() => leave.mutate()}>
          <LogOut aria-hidden="true" />
          Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
