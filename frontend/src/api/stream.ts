import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { apiGet, apiPost, ignoredSchema, listOf, withQuery } from './client';

/** Valor con el que Twitch quita la categoría del canal. */
export const UNSET_CATEGORY_ID = '0';

const categorySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Puede traer {width} y {height} para pedir la imagen a otro tamaño. */
  box_art_url: z.string().default(''),
});
export type StreamCategory = z.infer<typeof categorySchema>;

export function categoriesQuery(query: string) {
  const text = query.trim();
  return queryOptions({
    queryKey: ['categories', text],
    queryFn: async ({ signal }) => {
      const data = await apiGet(
        withQuery('/api/categories/search', { query: text }),
        z.object({ categories: listOf(categorySchema, 'categorías') }),
        signal
      );
      return data.categories;
    },
    enabled: text !== '',
  });
}

/** `categoryId` se omite si la persona no cambió la categoría. */
export function updateStreamInfo(input: { title: string; categoryId?: string }): Promise<unknown> {
  const body: Record<string, unknown> = { title: input.title.trim() };
  if (input.categoryId !== undefined) body.category_id = input.categoryId;
  return apiPost('/api/stream/update_info', body, ignoredSchema);
}

export function createClip(): Promise<unknown> {
  return apiPost('/api/create_clip', {}, ignoredSchema);
}
