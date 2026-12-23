import { Copy, ExternalLink } from 'lucide-react';
import { useId, useRef } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { parseUrl } from '@/lib/format';
import { notify } from '@/live';

import { Section } from './section';

const TWITCH_CONSOLE_URL = 'https://dev.twitch.tv/console/apps';

/** Twitch solo vuelve a direcciones con HTTPS, salvo localhost. */
function isAcceptedByTwitch(address: string): boolean {
  const url = parseUrl(address);
  return url?.protocol === 'https:' || url?.hostname === 'localhost';
}

/** Lo que hay que registrar una vez en la consola de Twitch. */
export function AppSection({ redirectUri }: { redirectUri: string }) {
  const inputId = useId();
  const hintId = useId();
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
    <Section title="Aplicación de Twitch">
      <div className="grid gap-2">
        <Label htmlFor={inputId} className="text-label text-muted-foreground">
          Dirección de retorno
        </Label>
        <div className="flex flex-wrap gap-2">
          <Input
            ref={inputRef}
            id={inputId}
            readOnly
            value={redirectUri}
            aria-describedby={hintId}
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
        <p id={hintId} className="text-body-sm text-muted-foreground">
          Regístrala en la{' '}
          <a href={TWITCH_CONSOLE_URL} target="_blank" rel="noopener noreferrer">
            consola de Twitch
            <ExternalLink aria-hidden="true" className="ml-1 inline size-3 align-baseline" />
          </a>
          , en «OAuth Redirect URLs».
        </p>
        {!isAcceptedByTwitch(redirectUri) && (
          <p className="text-body-sm text-warning">
            Twitch exige HTTPS en las direcciones que no son localhost. Para conectar las cuentas,
            abre la app en {localUrl} en el equipo del servidor.
          </p>
        )}
      </div>
    </Section>
  );
}
