import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { apiGet, apiPost, ignoredSchema, listOf } from './client';

const modelSchema = z.object({
  name: z.string(),
  display_name: z.string(),
  enabled: z.boolean(),
});
export type AgentModel = z.infer<typeof modelSchema>;

/** Solo los modelos que se pueden elegir. */
export function agentModelsQuery() {
  return queryOptions({
    queryKey: ['agent-models'],
    queryFn: async ({ signal }) => {
      const models = await apiGet('/api/models', listOf(modelSchema, 'modelos'), signal);
      return models.filter(model => model.enabled);
    },
    staleTime: Infinity,
  });
}

const usageSchema = z.object({
  model: z.string(),
  display_name: z.string(),
  rpm_used: z.number(),
  rpm_limit: z.number(),
  is_blocked: z.boolean(),
  next_slot_in: z.number().nullish(),
});
export type AgentUsage = z.infer<typeof usageSchema>;

/** Consumo del modelo en uso; null si el servidor no informa ninguno. */
export function agentUsageQuery() {
  return queryOptions({
    queryKey: ['agent-usage'],
    queryFn: async ({ signal }) => {
      const data = await apiGet(
        '/api/rpm',
        z.object({ statuses: listOf(usageSchema, 'consumo') }),
        signal
      );
      return data.statuses[0] ?? null;
    },
  });
}

export function switchAgentModel(model: string): Promise<{ message: string }> {
  return apiPost('/api/switch_model', { model }, z.object({ message: z.string() }));
}

/** La respuesta llega a todas las pantallas abiertas por el WebSocket (agent_response). */
export function askAgent(message: string): Promise<unknown> {
  return apiPost('/api/talk', { message }, ignoredSchema);
}

export function clearAgentChat(): Promise<unknown> {
  return apiPost('/api/agent/clear', {}, ignoredSchema);
}
