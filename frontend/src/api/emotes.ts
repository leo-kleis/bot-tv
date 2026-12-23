import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { safeHttpUrl } from '../lib/format';
import { getExternal } from './client';

/** Emotes de BetterTTV y FrankerFaceZ: código escrito en el chat -> imagen. */
export type EmoteMap = ReadonlyMap<string, string>;

const bttvListSchema = z.array(z.object({ id: z.string(), code: z.string() }));
const bttvChannelSchema = z.object({
  channelEmotes: bttvListSchema.catch([]),
  sharedEmotes: bttvListSchema.catch([]),
});
const ffzSchema = z.object({
  sets: z.record(
    z.string(),
    z.object({
      emoticons: z
        .array(z.object({ name: z.string(), urls: z.record(z.string(), z.string().nullable()) }))
        .catch([]),
    })
  ),
});

function addBttv(emotes: Map<string, string>, raw: unknown): void {
  const parsed = bttvListSchema.safeParse(raw);
  for (const emote of parsed.data ?? []) {
    emotes.set(emote.code, `https://cdn.betterttv.net/emote/${encodeURIComponent(emote.id)}/2x`);
  }
}

function addFfz(emotes: Map<string, string>, raw: unknown): void {
  const parsed = ffzSchema.safeParse(raw);
  for (const set of Object.values(parsed.data?.sets ?? {})) {
    for (const emote of set.emoticons) {
      const url = safeHttpUrl(emote.urls['2'] ?? emote.urls['1']);
      if (url) emotes.set(emote.name, url);
    }
  }
}

async function loadEmotes(channelId: string, signal: AbortSignal): Promise<EmoteMap> {
  const id = encodeURIComponent(channelId);
  const [bttvGlobal, ffzGlobal, bttvChannel, ffzChannel] = await Promise.all([
    getExternal('https://api.betterttv.net/3/cached/emotes/global', signal),
    getExternal('https://api.frankerfacez.com/v1/set/global', signal),
    getExternal(`https://api.betterttv.net/3/cached/users/twitch/${id}`, signal),
    // El servidor hace de intermediario: FrankerFaceZ responde 404 si el canal no tiene sala.
    getExternal(`/api/emotes/ffz/${id}`, signal),
  ]);

  const emotes = new Map<string, string>();
  addBttv(emotes, bttvGlobal);
  addFfz(emotes, ffzGlobal);
  const channel = bttvChannelSchema.safeParse(bttvChannel);
  addBttv(emotes, channel.data?.channelEmotes);
  addBttv(emotes, channel.data?.sharedEmotes);
  addFfz(emotes, ffzChannel);
  return emotes;
}

export function emotesQuery(channelId: string) {
  return queryOptions({
    queryKey: ['emotes', channelId],
    queryFn: ({ signal }) => loadEmotes(channelId, signal),
    enabled: channelId !== '',
    staleTime: Infinity,
  });
}
