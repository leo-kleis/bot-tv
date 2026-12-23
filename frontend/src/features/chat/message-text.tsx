import type { EmoteMap } from '@/api/emotes';
import type { ChatMessage } from '@/live';

const TWITCH_EMOTES_URL = 'https://static-cdn.jtvnw.net/emoticons/v2';

interface MessageTextProps {
  message: ChatMessage;
  /** Emotes de BetterTTV y FrankerFaceZ. */
  emotes: EmoteMap;
}

/** El texto de un mensaje con sus emotes como imágenes. Primero valen los propios de Twitch. */
export function MessageText({ message, emotes }: MessageTextProps) {
  const twitchEmotes = new Map(
    message.emotes.map(emote => [
      emote.text,
      `${TWITCH_EMOTES_URL}/${encodeURIComponent(emote.id)}/default/dark/2.0`,
    ])
  );
  const findEmote = (word: string) => twitchEmotes.get(word) ?? emotes.get(word);

  // Los espacios quedan como partes propias: el texto se rearma igual.
  const parts = message.text.split(/(\s+)/);
  if (!parts.some(findEmote)) return message.text;
  return parts.map((part, index) => {
    const url = findEmote(part);
    if (!url) return part;
    return (
      <img
        key={index}
        src={url}
        alt={part}
        title={part}
        className="mx-0.5 -mt-0.5 inline-block h-6 object-contain align-middle"
      />
    );
  });
}
