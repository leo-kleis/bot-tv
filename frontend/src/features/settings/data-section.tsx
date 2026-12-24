import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Shield, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { deleteAccount, exportData, meQuery } from '@/api/me';
import { sessionQuery } from '@/api/session';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { LineButton, Section, SettingLine } from '@/components/section';
import { ErrorState, LoadingState } from '@/components/view-states';
import { saveFile } from '@/lib/download';
import { DELETED_PARAM, leaveTo } from '@/lib/leave';
import { ENTRY_PATHS } from '@/lib/paths';
import { PRIVACY_DATE } from '@/lib/privacy';
import { forgetReading } from '@/lib/storage';
import { notify } from '@/live';

const EXPORT_FILE = 'bot-tv-mis-datos.zip';

/** Qué se guarda de la cuenta, llevárselo y borrarlo. */
export function DataSection() {
  const { data: me, error, refetch } = useQuery(meQuery());
  const isOwner = useQuery(sessionQuery()).data?.account?.is_owner ?? false;
  const [isAsking, setIsAsking] = useState(false);
  const download = useMutation({
    mutationFn: exportData,
    onSuccess: file => {
      saveFile(file, EXPORT_FILE);
      notify.success('Descargamos tus datos. Guárdalos bien: hay mensajes de otras personas.');
    },
    onError: failure => notify.error(failure.message),
  });
  const remove = useMutation({
    mutationFn: deleteAccount,
    onSuccess: () => {
      forgetReading();
      const what = isOwner ? 'servidor' : 'cuenta';
      leaveTo(`${ENTRY_PATHS.signIn}?${DELETED_PARAM}=${what}`);
    },
    onError: failure => {
      notify.error(failure.message);
      // Si falló a la mitad, la sesión ya se cerró: al preguntar, lleva a la entrada.
      void refetch();
    },
  });

  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!me) return <LoadingState>Cargando...</LoadingState>;

  return (
    <Section title="Tus datos">
      <div>
        <SettingLine
          icon={<Shield />}
          title="Qué se registra y por cuánto tiempo"
          value={`Aviso de privacidad del ${PRIVACY_DATE}`}
        >
          <LineButton asChild variant="secondary">
            <a href={ENTRY_PATHS.privacy} target="_blank" rel="noopener noreferrer">
              Leer
              <span className="sr-only"> el aviso de privacidad (se abre en otra pestaña)</span>
            </a>
          </LineButton>
        </SettingLine>
        <SettingLine
          icon={<Download />}
          title="Exportar"
          value="Un archivo con tu canal, historial, apodos y actividad. Sin claves."
        >
          <LineButton
            variant="secondary"
            aria-label="Exportar tus datos"
            blocked={download.isPending}
            onClick={() => download.mutate()}
          >
            {download.isPending ? 'Preparando...' : 'Exportar'}
          </LineButton>
        </SettingLine>
        <SettingLine
          icon={<Trash2 />}
          title="Borrar la cuenta"
          value="Borra tus datos, claves y conexiones. No se puede deshacer."
        >
          <LineButton
            variant="ghost"
            aria-label="Borrar la cuenta"
            blocked={remove.isPending}
            onClick={() => setIsAsking(true)}
          >
            {remove.isPending ? 'Borrando...' : 'Borrar'}
          </LineButton>
        </SettingLine>
      </div>
      <ConfirmDialog
        open={isAsking}
        tone="danger"
        title="¿Borrar tu cuenta?"
        description={`Se borran tu historial, apodos, claves y conexiones con Twitch${isOwner ? ', y la cuenta que envía los correos' : ''}. Escribe ${me.email} para confirmar.`}
        inputLabel="Tu correo"
        requiredText={me.email}
        confirmLabel="Borrar mi cuenta"
        onConfirm={email => {
          // Se cierra antes: puede abrirse la ventana que confirma quién es.
          setIsAsking(false);
          remove.mutate(email);
        }}
        onCancel={() => setIsAsking(false)}
      />
    </Section>
  );
}
