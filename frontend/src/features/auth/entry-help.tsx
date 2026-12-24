import { type ReactNode, useState } from 'react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { LINK } from '@/lib/link';

function Answer({ question, children }: { question: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="font-semibold text-foreground">{question}</h3>
      <p className="mt-0.5">{children}</p>
    </div>
  );
}

/** Enlace que abre las dudas más comunes de quien no logra entrar. */
export function EntryHelp() {
  const [isOpen, setIsOpen] = useState(false);
  useBackToClose(isOpen, () => setIsOpen(false));

  return (
    <>
      <button type="button" className={LINK} onClick={() => setIsOpen(true)}>
        Ayuda
      </button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent>
          <DialogHeader className="shrink-0">
            <DialogTitle>Ayuda para entrar</DialogTitle>
            <DialogDescription className="sr-only">Preguntas frecuentes</DialogDescription>
          </DialogHeader>
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-5.5 py-5 text-body-sm text-soft-foreground phone:px-3.5 short:px-3.5 short:py-3">
            <Answer question="¿Cómo creo una cuenta?">
              Con el enlace de tu invitación, que envía quien administra este servidor. Sirve una
              vez y vence en 48 horas.
            </Answer>
            <Answer question="¿Qué contraseña uso?">
              La que creaste en bot-tv. La de Twitch solo se escribe en la página de Twitch.
            </Answer>
            <Answer question="Entré con Twitch y dice que no está vinculada">
              Primero entra con tu contraseña o tu llave y vincula Twitch en Configuración. Si
              tienes dos cuentas de Twitch, puede que el navegador haya usado la otra.
            </Answer>
            <Answer question="Mi llave de acceso no aparece">
              Una llave sirve en la dirección donde la creaste. Si abriste la app con otra, entra de
              otra forma y agrega una llave ahí.
            </Answer>
            <Answer question="No llega el correo">
              Revisa la carpeta de spam. Si no está, espera un minuto y pide otro.
            </Answer>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
