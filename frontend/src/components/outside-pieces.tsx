import { Copy, ExternalLink } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { Button } from '@/components/ui/button';
import { INLINE_LINK } from '@/lib/link';

export function OutsideLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={INLINE_LINK}>
      {children}
      <ExternalLink aria-hidden="true" className="ml-1 inline size-3 align-baseline" />
      <span className="sr-only"> (se abre en otra pestaña)</span>
    </a>
  );
}

/** Dirección que hay que escribir en el otro sitio, para que después vuelva aquí. */
export function ReturnAddress({ address }: { address: string }) {
  const [isCopied, setIsCopied] = useState(false);

  async function copy(): Promise<void> {
    await navigator.clipboard.writeText(address);
    setIsCopied(true);
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border border-line-soft bg-well py-1.5 pr-1.5 pl-3">
      <code className="min-w-0 flex-1 text-body-sm wrap-anywhere">{address}</code>
      <Button size="sm" variant="secondary" onClick={() => void copy().catch(() => undefined)}>
        <Copy aria-hidden="true" />
        {isCopied ? 'Copiada' : 'Copiar'}
      </Button>
      <span role="status" className="sr-only">
        {isCopied && 'Dirección copiada'}
      </span>
    </div>
  );
}
