import { useQuery } from '@tanstack/react-query';
import { Bot, Database, Settings, Shield, SlidersHorizontal, UserRound } from 'lucide-react';
import { Navigate, useLocation } from 'react-router';

import { accountsQuery } from '@/api/accounts';
import { type SectionLink, SectionLayout } from '@/components/section-layout';
import { TwitchIcon } from '@/components/twitch-icon';
import { useAnnounceLogin, useLoginResult } from '@/hooks/use-login-result';
import { SETTINGS_PATHS } from '@/lib/paths';

import { AccountSection } from './account-section';
import { AgentSection } from './agent-section';
import { DataSection } from './data-section';
import { HelpDialog } from './help-dialog';
import { PreferencesSection } from './preferences-section';
import { SecuritySection } from './security-section';
import { TwitchSection } from './twitch-section';

const SECTIONS: readonly SectionLink[] = [
  { path: SETTINGS_PATHS.account, name: 'Cuenta', icon: UserRound },
  { path: SETTINGS_PATHS.security, name: 'Seguridad', icon: Shield },
  { path: SETTINGS_PATHS.twitch, name: 'Twitch', icon: TwitchIcon },
  { path: SETTINGS_PATHS.agent, name: 'Agente', icon: Bot },
  { path: SETTINGS_PATHS.preferences, name: 'Preferencias', icon: SlidersHorizontal },
  { path: SETTINGS_PATHS.data, name: 'Tus datos', icon: Database },
];

/** Ayuda para conectar las cuentas, solo en su sección. */
function TwitchHelp() {
  return <HelpDialog redirectUri={useQuery(accountsQuery()).data?.redirect_uri} />;
}

/** Configuración por secciones: lo propio de la cuenta con que se entró. */
export function SettingsView() {
  const { pathname } = useLocation();
  const result = useLoginResult();
  useAnnounceLogin(result);
  if (!SECTIONS.some(section => section.path === pathname)) {
    return <Navigate to={SETTINGS_PATHS.account} replace />;
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-10 shrink-0 appear-0 items-center justify-between gap-2 border-b border-line-soft bg-panel px-4 py-1.5 short:min-h-8 short:px-3">
        {/* El título de la vista ya lo da el marco (h1); esto es para quien ve la pantalla. */}
        <p aria-hidden="true" className="flex items-center gap-2 text-h4 font-bold">
          <Settings className="size-4.5 shrink-0" />
          Configuración
        </p>
        {pathname === SETTINGS_PATHS.twitch && <TwitchHelp />}
      </div>
      <SectionLayout label="Secciones de Configuración" sections={SECTIONS} current={pathname}>
        {pathname === SETTINGS_PATHS.account && <AccountSection />}
        {pathname === SETTINGS_PATHS.security && <SecuritySection />}
        {pathname === SETTINGS_PATHS.twitch && (
          <TwitchSection result={result?.path === pathname ? result : null} />
        )}
        {pathname === SETTINGS_PATHS.agent && <AgentSection />}
        {pathname === SETTINGS_PATHS.preferences && <PreferencesSection />}
        {pathname === SETTINGS_PATHS.data && <DataSection />}
      </SectionLayout>
    </div>
  );
}
