import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';

import { ALERTS_KEY, alertsQuery, reviewAlert } from '@/api/admin';
import { LineButton, Section, SettingLine } from '@/components/section';
import { ErrorState, LoadingState } from '@/components/view-states';
import { formatDate } from '@/lib/format';
import { ADMIN_PATHS } from '@/lib/paths';
import { cn } from '@/lib/utils';
import { notify } from '@/live';

/** Las reglas, que están en el servidor (admin/alerts.py). */
const RULES: readonly (readonly [string, string])[] = [
  ['Intentos de entrada', '10 fallos en 15 minutos'],
  ['Dispositivo nuevo', 'La primera entrada desde él'],
  ['Datos de otra cuenta', 'Un solo intento'],
  ['Moderación masiva', '20 acciones en 10 minutos'],
  ['Cambios delicados', 'Correo, contraseña, llave, Twitch o refuerzos'],
  ['Auditoría alterada', 'Siempre'],
];
const SERIOUS: ReadonlySet<string> = new Set(['foreign_data', 'audit_broken', 'sign_in_attempts']);

/** Lo que conviene mirar, y cuándo se avisa. */
export function AlertsSection() {
  const queryClient = useQueryClient();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { data, error, refetch } = useQuery(alertsQuery());
  const review = useMutation({
    mutationFn: reviewAlert,
    onError: failure => notify.error(failure.message),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ALERTS_KEY });
      // La línea ya no está, y con ella el botón que tenía el foco.
      headingRef.current?.focus();
    },
  });

  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <LoadingState>Cargando las alertas...</LoadingState>;
  return (
    <>
      <Section title="Por revisar" headingRef={headingRef}>
        {data.pending.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">Ninguna.</p>
        ) : (
          <div>
            {data.pending.map(alert => (
              <SettingLine
                key={alert.id}
                icon={
                  <TriangleAlert
                    className={cn(SERIOUS.has(alert.kind) ? 'text-destructive' : 'text-warning')}
                  />
                }
                title={alert.title}
                value={
                  <>
                    {alert.text}
                    <span className="block tabular-nums">{formatDate(alert.at)}</span>
                  </>
                }
              >
                {alert.account_number !== null && (
                  <LineButton asChild variant="secondary">
                    <Link to={`${ADMIN_PATHS.accounts}?cuenta=${alert.account_number}`}>
                      Ver la cuenta
                    </Link>
                  </LineButton>
                )}
                <LineButton
                  variant="ghost"
                  aria-label={`Listo: ${alert.title}`}
                  blocked={review.isPending}
                  onClick={() => review.mutate(alert.id)}
                >
                  Listo
                </LineButton>
              </SettingLine>
            ))}
          </div>
        )}
      </Section>
      <Section title="Cuándo avisar">
        <div>
          {RULES.map(([name, when]) => (
            <SettingLine key={name} title={name} value={when} />
          ))}
          <SettingLine title="Avisar a" value={data.email} />
        </div>
      </Section>
    </>
  );
}
