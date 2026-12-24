import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, MailWarning } from 'lucide-react';
import { useRef, useState } from 'react';

import {
  changeMail,
  discardMail,
  MAIL_KEY,
  mailQuery,
  type MailState,
  tryMail,
} from '@/api/server';
import { ConnectGmailForm } from '@/components/connect-gmail';
import { Notice } from '@/components/notice';
import { LineButton, Section, SettingLine } from '@/components/section';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorState, LoadingState } from '@/components/view-states';
import { useBackToClose } from '@/hooks/use-back-to-close';
import {
  CONNECTED,
  describeGoogleFailure,
  useGoogleResult,
  WRONG_APP,
} from '@/hooks/use-google-result';
import { useOutsideTrip } from '@/hooks/use-outside-trip';
import { focusFirstField } from '@/lib/focus';
import { formatNumber } from '@/lib/format';
import { notify } from '@/live';

const NOT_SENDING = 'not_sending';

function ChangeForm({ mail }: { mail: MailState }) {
  // Otra cuenta necesita su propio proyecto: es lo que casi siempre se viene a hacer.
  const [isSameProject, setIsSameProject] = useState(false);
  const trip = useOutsideTrip(changeMail);
  return (
    <div className="grid gap-4">
      {trip.error && <Notice tone="error">{trip.error.message}</Notice>}
      <ConnectGmailForm
        redirectUri={mail.redirect_uri}
        clientId={isSameProject ? mail.client_id : null}
        {...(mail.client_id && {
          choice: {
            label: isSameProject ? 'Usar otras claves' : 'Usar las claves guardadas',
            onChange: () => setIsSameProject(!isSameProject),
          },
        })}
        trip={trip}
      />
    </div>
  );
}

/** La cuenta nueva dio permiso, pero todavía no envía. */
function WaitingLine({ mail, onTried }: { mail: MailState; onTried: () => void }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: MAIL_KEY });
  const again = useMutation({
    mutationFn: tryMail,
    onSuccess: () => {
      notify.success(`Los correos salen ahora de ${mail.waiting_address}.`);
      onTried();
    },
    onError: error => notify.error(error.message),
    onSettled: refresh,
  });
  const discard = useMutation({
    mutationFn: discardMail,
    onSuccess: onTried,
    onError: error => notify.error(error.message),
    onSettled: refresh,
  });
  const isBusy = again.isPending || discard.isPending;
  return (
    <SettingLine
      icon={<MailWarning />}
      title={`${mail.waiting_address} todavía no envía`}
      value={mail.waiting_error}
    >
      <LineButton variant="ghost" blocked={isBusy} onClick={() => discard.mutate()}>
        Descartar
      </LineButton>
      <LineButton blocked={isBusy} onClick={() => again.mutate()}>
        {again.isPending ? 'Probando...' : 'Probar otra vez'}
      </LineButton>
    </SettingLine>
  );
}

/** Desde qué cuenta salen los correos de la app. */
export function MailSection({ sentToday, limit }: { sentToday: number; limit: number }) {
  const { data: mail, error, refetch } = useQuery(mailQuery());
  const result = useGoogleResult();
  const [isChanging, setIsChanging] = useState(result === WRONG_APP);
  const close = () => setIsChanging(false);
  useBackToClose(isChanging, close);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const test = useMutation({
    mutationFn: tryMail,
    onSuccess: () => notify.success('Enviamos una prueba a tu correo.'),
    onError: failure => notify.error(failure.message),
  });

  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!mail) return <LoadingState>Cargando...</LoadingState>;

  // Si la prueba no salió, lo dice la línea de la cuenta que espera.
  const failure = result === NOT_SENDING ? null : describeGoogleFailure(result);
  return (
    <Section title="Correos" headingRef={headingRef}>
      {result === CONNECTED && mail.address && (
        <Notice tone="success">
          Los correos salen ahora de {mail.address}. Enviamos una prueba a tu correo.
        </Notice>
      )}
      {failure && <Notice tone="error">{failure}</Notice>}
      <div>
        <SettingLine
          icon={<Mail />}
          title="Envía los correos de la app"
          value={
            mail.address
              ? `${mail.address} · ${formatNumber(sentToday)} de ${formatNumber(limit)} en 24 horas`
              : 'Ninguna cuenta: no hay invitaciones, avisos ni recuperación'
          }
        >
          {mail.address && !mail.waiting_address && (
            <LineButton variant="ghost" blocked={test.isPending} onClick={() => test.mutate()}>
              {test.isPending ? 'Enviando...' : 'Enviar una prueba'}
            </LineButton>
          )}
          <LineButton
            variant={mail.address ? 'secondary' : 'default'}
            aria-label="Cambiar la cuenta que envía los correos"
            onClick={() => setIsChanging(true)}
          >
            {mail.address ? 'Cambiar' : 'Conectar'}
          </LineButton>
        </SettingLine>
        {mail.waiting_address && (
          <WaitingLine mail={mail} onTried={() => headingRef.current?.focus()} />
        )}
      </div>
      <Dialog open={isChanging} onOpenChange={isOpen => !isOpen && close()}>
        <DialogContent onOpenAutoFocus={focusFirstField}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{mail.address ? 'Cambiar la cuenta' : 'Conectar una cuenta'}</DialogTitle>
            <DialogDescription>
              {mail.address
                ? `Sigue ${mail.address} hasta que la nueva envíe una prueba.`
                : 'Google solo dejará enviar: la app no puede leer tus correos.'}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-5 phone:p-3.5 short:p-3.5">
            <ChangeForm mail={mail} />
          </div>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
