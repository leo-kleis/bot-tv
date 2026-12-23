import { Gamepad2 } from 'lucide-react';
import { useState } from 'react';

import type { StreamCategory } from '@/api/stream';
import { safeHttpUrl } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Tamaño en pantalla; la imagen se pide al doble para pantallas densas. */
const ART_SIZES = {
  card: { width: 50, height: 66, className: 'h-16.5 w-12.5 rounded-sm' },
  row: { width: 28, height: 38, className: 'h-9.5 w-7 rounded-xs' },
} as const;
const PIXEL_DENSITY = 2;

interface CategoryArtProps {
  category: StreamCategory;
  size: keyof typeof ART_SIZES;
}

/** Portada de una categoría de Twitch, o un icono si no tiene o no carga. El nombre va al lado. */
export function CategoryArt({ category, size }: CategoryArtProps) {
  const { width, height, className } = ART_SIZES[size];
  const url = safeHttpUrl(
    category.box_art_url
      .replace('{width}', String(width * PIXEL_DENSITY))
      .replace('{height}', String(height * PIXEL_DENSITY))
  );
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!url || url === failedUrl) {
    return (
      <span
        className={cn(
          'flex shrink-0 items-center justify-center bg-foreground/6 text-muted-foreground',
          className
        )}
      >
        <Gamepad2 aria-hidden="true" className="size-4" />
      </span>
    );
  }
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      className={cn('shrink-0 bg-background/50 object-cover', className)}
      onError={() => setFailedUrl(url)}
    />
  );
}
