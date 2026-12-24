import { Minus, Plus, SlidersHorizontal } from 'lucide-react';
import { useId, useState } from 'react';

import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { formatNumber } from '@/lib/format';
import { clampTextSize, TEXT_SIZE, useHideBots, useTextSize } from '@/lib/storage';

function sizeName(size: number): string {
  if (size <= 13) return 'Pequeño';
  if (size <= 15) return 'Normal';
  if (size <= 17) return 'Mediano';
  if (size <= 19) return 'Grande';
  return 'Muy grande';
}

function TextSizeControl() {
  const [size, setSize] = useTextSize();
  const labelId = useId();

  return (
    <div className="grid gap-2">
      <Label id={labelId} className="font-normal text-soft-foreground">
        Tamaño de texto
      </Label>
      <div className="flex items-center gap-2.5">
        <Tip label="Reducir tamaño de texto">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Reducir tamaño de texto"
            blocked={size <= TEXT_SIZE.min}
            onClick={() => setSize(clampTextSize(size - TEXT_SIZE.step))}
          >
            <Minus aria-hidden="true" />
          </Button>
        </Tip>
        <Slider
          aria-labelledby={labelId}
          min={TEXT_SIZE.min}
          max={TEXT_SIZE.max}
          step={TEXT_SIZE.step}
          value={[size]}
          getValueText={value => `${formatNumber(value)} píxeles`}
          onValueChange={([next]) => next !== undefined && setSize(clampTextSize(next))}
        />
        <Tip label="Aumentar tamaño de texto">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Aumentar tamaño de texto"
            blocked={size >= TEXT_SIZE.max}
            onClick={() => setSize(clampTextSize(size + TEXT_SIZE.step))}
          >
            <Plus aria-hidden="true" />
          </Button>
        </Tip>
      </div>
    </div>
  );
}

function HideBotsControl() {
  const [hideBots, setHideBots] = useHideBots();
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="font-normal text-soft-foreground">
        Ocultar mensajes de bots
      </Label>
      <Switch id={id} checked={hideBots} onCheckedChange={setHideBots} />
    </div>
  );
}

/** Botón de cabecera con las preferencias de lectura. `showHideBots` solo tiene sentido en el chat. */
export function DisplaySettings({ showHideBots = false }: { showHideBots?: boolean }) {
  const [open, setOpen] = useState(false);
  const [size] = useTextSize();
  useBackToClose(open, () => setOpen(false));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="toolbar" size="xs">
          <SlidersHorizontal aria-hidden="true" />
          <span className="slim:sr-only">Visualización</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={12}
        aria-label="Opciones de visualización"
        className="w-72.5 gap-3 px-4 py-3.5 short:px-3 short:py-2.5"
      >
        <div className="flex justify-between gap-2 text-label text-muted-foreground">
          <span>Visualización</span>
          <span>
            {formatNumber(size)}px ({sizeName(size)})
          </span>
        </div>
        <TextSizeControl />
        {showHideBots && <HideBotsControl />}
      </PopoverContent>
    </Popover>
  );
}
