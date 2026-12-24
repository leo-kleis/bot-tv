import { useQuery } from '@tanstack/react-query';
import { Bot, Database, Mail, Settings, Shield, SlidersHorizontal, UserRound } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';

import { accountsQuery } from '@/api/accounts';
import { sessionQuery } from '@/api/session';
import { type SectionLink, SectionLayout } from '@/components/section-layout';
import { TwitchIcon } from '@/components/twitch-icon';
import { LoadingState } from '@/components/view-states';
import { SETTINGS_PATHS } from '@/lib/paths';
import { notify } from '@/live';

import { AccountSection } from './account-section';
import { AgentSection } from './agent-section';
import { DataSection } from './data-section';
import { HelpDialog } from './help-dialog';
import { type LoginResult, ROLE_LABELS, useLoginResult } from './login-result';
import { MailSection } from './mail-section';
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

/** Es de todo el servidor, no de una cuenta. */
const OWNER_SECTION: SectionLink = { path: SETTINGS_PATHS.mail, name: 'Correos', icon: Mail };

/** Al volver de Twitch: avisa una vez cómo salió y deja la dirección sin el resultado. */
function useAnnounceLogin(result: LoginResult | null): void {
  const navigate = useNavigate();
  const isAnnounced = useRef(false);
  useEffect(() => {
    if (!result || isAnnounced.current) return;
    isAnnounced.current = true;
    if (result.isConfirmed) notify.success('Confirmado. Ahora puedes hacer el cambio.');
    else if (!result.failure && result.role) {
      notify.success(`Cuenta ${ROLE_LABELS[result.role]} conectada.`);
    } else if (result.failure && result.path !== SETTINGS_PATHS.twitch) {
      // En Twitch el fallo se escribe junto a la cuenta.
      notify.error(result.failure);
    }
    void navigate(result.path, { replace: true });
  }, [result, navigate]);
}

/** Ayuda para conectar las cuentas, solo en su sección. */
function TwitchHelp() {
  return <HelpDialog redirectUri={useQuery(accountsQuery()).data?.redirect_uri} />;
}

/** Configuración por secciones: lo propio de la cuenta con que se entró. */
export function SettingsView() {
  const { pathname } = useLocation();
  const result = useLoginResult();
  useAnnounceLogin(result);
  const session = useQuery(sessionQuery());
  const isOwner = session.data?.account?.is_owner ?? false;
  const sections = isOwner ? [...SECTIONS, OWNER_SECTION] : SECTIONS;
  if (!sections.some(section => section.path === pathname)) {
    // Todavía no se sabe quién es: no hay que sacar de aquí a quien administra.
    if (pathname === OWNER_SECTION.path && session.isPending) {
      return <LoadingState>Cargando...</LoadingState>;
    }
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
      <SectionLayout label="Secciones de Configuración" sections={sections} current={pathname}>
        {pathname === SETTINGS_PATHS.account && <AccountSection />}
        {pathname === SETTINGS_PATHS.security && <SecuritySection />}
        {pathname === SETTINGS_PATHS.twitch && (
          <TwitchSection result={result?.path === pathname ? result : null} />
        )}
        {pathname === SETTINGS_PATHS.agent && <AgentSection />}
        {pathname === SETTINGS_PATHS.preferences && <PreferencesSection />}
        {pathname === SETTINGS_PATHS.data && <DataSection />}
        {pathname === SETTINGS_PATHS.mail && <MailSection />}
      </SectionLayout>
    </div>
  );
}
