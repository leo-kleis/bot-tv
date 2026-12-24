import { cn } from '@/lib/utils';

/** Lo más que Twitch admite en un mensaje. */
export const MAX_MESSAGE_LENGTH = 500;
/** El contador solo aparece cuando el límite está cerca. */
const COUNTER_VISIBLE_LEFT = 100;
const COUNTER_WARNING_LEFT = 30;

export function LengthCounter({ length }: { length: number }) {
  const left = MAX_MESSAGE_LENGTH - length;
  if (left > COUNTER_VISIBLE_LEFT) return null;
  return (
    <>
      <span
        className={cn(
          'text-micro whitespace-nowrap text-muted-foreground tabular-nums',
          left <= COUNTER_WARNING_LEFT && 'font-semibold text-warning',
          left <= 0 && 'text-destructive'
        )}
      >
        {length}/{MAX_MESSAGE_LENGTH}
      </span>
      <span role="status" className="sr-only">
        {left <= 0 && 'Llegaste al máximo de caracteres'}
      </span>
    </>
  );
}
