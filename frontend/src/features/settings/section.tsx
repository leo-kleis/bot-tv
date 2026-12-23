import type { ReactNode } from 'react';

/** Una sección de Configuración: título, contenido y una línea que la separa de la siguiente. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-b py-6 first:pt-0 last:border-b-0 last:pb-0 short:gap-2 short:py-4">
      <h2 className="text-h3 font-bold">{title}</h2>
      {children}
    </section>
  );
}
