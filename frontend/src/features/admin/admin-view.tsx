import { useQuery } from '@tanstack/react-query';
import { Activity, Bell, FileText, Server, Shield, Users } from 'lucide-react';
import { Navigate, useLocation } from 'react-router';

import { alertsQuery } from '@/api/admin';
import { sessionQuery } from '@/api/session';
import { type SectionLink, SectionLayout } from '@/components/section-layout';
import { LoadingState } from '@/components/view-states';
import { useAnnounceLogin, useLoginResult } from '@/hooks/use-login-result';
import { ADMIN_PATHS, PATHS } from '@/lib/paths';

import { AccountsSection } from './accounts-section';
import { ActivitySection } from './activity-section';
import { AlertsSection } from './alerts-section';
import { LogsSection } from './logs-section';
import { ServerSection } from './server-section';

const SECTIONS: readonly SectionLink[] = [
  { path: ADMIN_PATHS.activity, name: 'Actividad', icon: Activity },
  { path: ADMIN_PATHS.accounts, name: 'Cuentas', icon: Users },
  { path: ADMIN_PATHS.logs, name: 'Registros', icon: FileText },
  { path: ADMIN_PATHS.alerts, name: 'Alertas', icon: Bell },
  { path: ADMIN_PATHS.server, name: 'Servidor', icon: Server },
];
const WIDE: ReadonlySet<string> = new Set([
  ADMIN_PATHS.activity,
  ADMIN_PATHS.accounts,
  ADMIN_PATHS.logs,
]);

/** Las secciones, con cuántas alertas faltan por revisar. */
function useSections(isOwner: boolean): readonly SectionLink[] {
  const { data } = useQuery({ ...alertsQuery(), enabled: isOwner });
  const pending = data?.pending.length ?? 0;
  if (pending === 0) return SECTIONS;
  return SECTIONS.map(section =>
    section.path === ADMIN_PATHS.alerts ? { ...section, count: pending } : section
  );
}

/** Qué hace cada cuenta, y cómo está el servidor. Solo para quien administra. */
export function AdminView() {
  const { pathname } = useLocation();
  // A veces se vuelve de Twitch: de haber demostrado quién es.
  useAnnounceLogin(useLoginResult());
  const session = useQuery(sessionQuery());
  const isOwner = session.data?.account?.is_owner ?? false;
  const sections = useSections(isOwner);
  const current = sections.find(section => section.path === pathname);

  if (session.isPending) return <LoadingState>Cargando...</LoadingState>;
  if (!isOwner) return <Navigate to={PATHS.chat} replace />;
  if (!current) return <Navigate to={ADMIN_PATHS.activity} replace />;
  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-10 shrink-0 appear-0 items-center border-b border-line-soft bg-panel px-4 py-1.5 short:min-h-8 short:px-3">
        <p aria-hidden="true" className="flex items-center gap-2 text-h4 font-bold">
          <Shield className="size-4.5 shrink-0" />
          Administración
        </p>
      </div>
      <SectionLayout
        label="Secciones de Administración"
        sections={sections}
        current={pathname}
        isWide={WIDE.has(pathname)}
      >
        {pathname === ADMIN_PATHS.activity && <ActivitySection />}
        {pathname === ADMIN_PATHS.accounts && <AccountsSection />}
        {pathname === ADMIN_PATHS.logs && <LogsSection />}
        {pathname === ADMIN_PATHS.alerts && <AlertsSection />}
        {pathname === ADMIN_PATHS.server && <ServerSection />}
      </SectionLayout>
    </div>
  );
}
