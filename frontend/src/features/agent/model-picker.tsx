import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { agentModelsQuery, type AgentUsage, agentUsageQuery, switchAgentModel } from '@/api/agent';
import { SelectField } from '@/components/select-field';
import { cn } from '@/lib/utils';
import { notify } from '@/live';

function usageColor(usage: AgentUsage | null | undefined): string {
  if (usage?.is_blocked) return 'bg-destructive';
  return usage && usage.rpm_used > 0 ? 'bg-warning' : 'bg-success';
}

/** Consultas por minuto del modelo en uso, y cuánto falta si ya no quedan. */
function UsageBadge({ usage }: { usage: AgentUsage }) {
  const wait = usage.is_blocked && usage.next_slot_in ? Math.ceil(usage.next_slot_in) : null;
  return (
    <span
      className={cn(
        'text-micro font-semibold whitespace-nowrap text-muted-foreground tabular-nums',
        usage.is_blocked &&
          'rounded-sm border border-destructive/35 bg-destructive/14 px-2 py-0.5 text-destructive'
      )}
    >
      {usage.rpm_used}/{usage.rpm_limit} RPM
      {wait !== null && ` · ${wait}s`}
    </span>
  );
}

/** Elige el modelo que responde y muestra su consumo. */
export function ModelPicker({ disabled }: { disabled: boolean }) {
  const queryClient = useQueryClient();
  const { data: models = [] } = useQuery(agentModelsQuery());
  const { data: usage } = useQuery(agentUsageQuery());

  const change = useMutation({
    mutationFn: switchAgentModel,
    onSuccess: async ({ message }) => {
      notify.success(message || 'Modelo actualizado.');
      await queryClient.invalidateQueries({ queryKey: agentUsageQuery().queryKey });
    },
    onError: error => notify.error(error.message || 'No se pudo cambiar el modelo.'),
  });
  // El elegido se ve de inmediato, sin esperar a que el servidor confirme.
  const selected = change.isPending ? change.variables : (usage?.model ?? '');

  return (
    <>
      <SelectField
        label="Seleccionar modelo de IA"
        placeholder="Modelo IA"
        size="sm"
        className="w-auto max-w-60"
        options={models.map(model => ({
          value: model.name,
          label: model.display_name || model.name,
        }))}
        value={selected}
        disabled={disabled || models.length === 0}
        prefix={
          <span
            aria-hidden="true"
            className={cn('size-1.75 shrink-0 rounded-full', usageColor(usage))}
          />
        }
        onValueChange={model => {
          if (!change.isPending && model !== usage?.model) change.mutate(model);
        }}
      />
      {usage && <UsageBadge usage={usage} />}
    </>
  );
}
