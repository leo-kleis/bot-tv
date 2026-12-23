import { CircleHelp, Copy, ExternalLink } from 'lucide-react';
import { type ReactNode, useId, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { parseUrl } from '@/lib/format';
import { keepOpenOnToast } from '@/lib/toast-area';
import { notify } from '@/live';

const TWITCH_CONSOLE_URL = 'https://dev.twitch.tv/console/apps';

/** Twitch solo vuelve a direcciones con HTTPS, salvo localhost. */
function isAcceptedByTwitch(address: string): boolean {
  const url = parseUrl(address);
  return url?.protocol === 'https:' || url?.hostname === 'localhost';
}

function ReturnAddress({ redirectUri }: { redirectUri: string }) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const localUrl = `http://localhost:${window.location.port || '80'}`;

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(redirectUri);
      notify.success('Dirección de retorno copiada.');
    } catch {
      // El navegador solo deja copiar en páginas seguras: queda seleccionada para copiarla a mano.
      inputRef.current?.select();
      notify.error('El navegador no permitió copiar. La dirección quedó seleccionada.');
    }
  }

  return (
    <div className="mt-2 grid gap-2">
      <Label htmlFor={inputId} className="sr-only">
        Dirección de retorno
      </Label>
      <div className="flex flex-wrap gap-2">
        <Input
          ref={inputRef}
          id={inputId}
          readOnly
          value={redirectUri}
          className="h-10 min-w-0 flex-[1_1_220px] text-body-sm"
          onFocus={event => event.target.select()}
        />
        <Button
          variant="secondary"
          aria-label="Copiar dirección de retorno"
          className="min-h-10 px-3.5 text-body-sm phone:min-h-11 phone:w-full"
          onClick={() => void copy()}
        >
          <Copy aria-hidden="true" />
          Copiar
        </Button>
      </div>
      {!isAcceptedByTwitch(redirectUri) && (
        <p className="text-body-sm text-warning">
          Twitch exige HTTPS en las direcciones que no son localhost. Para conectar las cuentas,
          abre la app en {localUrl} en el equipo del servidor.
        </p>
      )}
    </div>
  );
}

function Step({ number, children }: { number: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden="true"
        className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-caption font-bold text-highlight"
      >
        {number}
      </span>
      <div className="min-w-0 flex-1 pt-0.5">{children}</div>
    </li>
  );
}

function Answer({ question, children }: { question: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="font-semibold text-foreground">{question}</h3>
      <p className="mt-0.5">{children}</p>
    </div>
  );
}

/** Botón que explica cómo conectar una cuenta por primera vez y qué hacer si falla. */
export function HelpDialog({ redirectUri }: { redirectUri: string | undefined }) {
  const [isOpen, setIsOpen] = useState(false);
  useBackToClose(isOpen, () => setIsOpen(false));

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        blocked={redirectUri === undefined}
        onClick={() => setIsOpen(true)}
      >
        <CircleHelp aria-hidden="true" />
        Ayuda
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent onInteractOutside={keepOpenOnToast}>
          <DialogHeader className="shrink-0 pr-14">
            <DialogTitle>Conectar con Twitch</DialogTitle>
            <DialogDescription>Los dos primeros pasos se hacen una sola vez.</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-5.5 py-5 text-body-sm text-soft-foreground phone:px-3.5 short:px-3.5 short:py-3">
            <ol className="grid gap-4">
              <Step number={1}>
                Copia la dirección de retorno.
                <ReturnAddress redirectUri={redirectUri ?? ''} />
              </Step>
              <Step number={2}>
                En la{' '}
                <a
                  href={TWITCH_CONSOLE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-highlight underline underline-offset-2"
                >
                  consola de Twitch
                  <ExternalLink aria-hidden="true" className="ml-1 inline size-3 align-baseline" />
                </a>
                , abre tu aplicación, agrégala en «OAuth Redirect URLs» y guarda.
              </Step>
              <Step number={3}>
                Vuelve aquí, presiona Conectar y entra a Twitch con la cuenta que corresponda.
              </Step>
            </ol>
            <div className="mt-5 grid gap-4 border-t border-line-soft pt-5">
              <Answer question="Twitch abre una página que no carga">
                Si su dirección dice «redirect_mismatch», la de retorno no está registrada o no es
                idéntica. Repite los pasos 1 y 2.
              </Answer>
              <Answer question="¿Necesito la cuenta Bot?">
                No. Con la de Streamer funciona toda la app. La del bot sirve para que las
                respuestas y la moderación salgan con otro nombre, y tiene que ser moderadora de tu
                canal.
              </Answer>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
