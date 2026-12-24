import { type ReactNode, useEffect, useRef } from 'react';

/** La primera pantalla de la página ya se mostró: esa la anuncia el navegador al cargar. */
let hasShownOne = false;

interface EntryPageProps {
  title: string;
  text?: ReactNode;
  /** Qué pasó con lo último que se hizo, junto al formulario. */
  notice?: ReactNode;
  children?: ReactNode;
}

/** Una pantalla de la entrada: qué es, qué pasó y qué se puede hacer. */
export function EntryPage({ title, text, notice, children }: EntryPageProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${title} – bot-tv`;
    // Al pasar de una pantalla a otra, el foco va al título: así se anuncia dónde se está.
    if (hasShownOne) headingRef.current?.focus();
    hasShownOne = true;
  }, [title]);

  return (
    <div className="grid appear-children gap-5 [--appear-base:0ms]">
      <div className="grid gap-1.5">
        <h1 ref={headingRef} tabIndex={-1} className="text-h2 font-bold outline-none">
          {title}
        </h1>
        {text && <p className="text-body-sm text-soft-foreground">{text}</p>}
      </div>
      {notice}
      {children}
    </div>
  );
}
