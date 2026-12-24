import { useId } from 'react';

import { Section } from '@/components/section';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { formatNumber } from '@/lib/format';
import { clampTextSize, TEXT_SIZE, useHideBots, useTextSize } from '@/lib/storage';

import { VisitedSection } from './visited-section';

function TextSizeLine() {
  const [size, setSize] = useTextSize();
  const id = useId();
  return (
    <div className="grid gap-3 pt-1 pb-3.5">
      <div className="flex items-center justify-between gap-3">
        <p id={id} className="text-body font-semibold">
          Tamaño del texto
        </p>
        <p className="text-body-sm text-muted-foreground tabular-nums">{formatNumber(size)} px</p>
      </div>
      <Slider
        aria-labelledby={id}
        min={TEXT_SIZE.min}
        max={TEXT_SIZE.max}
        step={TEXT_SIZE.step}
        value={[size]}
        getValueText={value => `${formatNumber(value)} píxeles`}
        onValueChange={([next]) => next !== undefined && setSize(clampTextSize(next))}
      />
      <p
        aria-hidden="true"
        className="rounded-lg bg-well px-3.5 py-2.5 text-reading wrap-anywhere text-soft-foreground"
      >
        <strong className="text-highlight">luna_pixel</strong> buenas a todos
      </p>
    </div>
  );
}

function HideBotsLine() {
  const [hideBots, setHideBots] = useHideBots();
  const id = useId();
  return (
    <div className="flex items-center gap-4 border-t border-line-soft py-3.5 last:pb-0">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block text-body font-semibold">Ocultar mensajes de bots</span>
        <span id={`${id}-text`} className="block text-body-sm text-muted-foreground">
          En el chat de tu canal.
        </span>
      </label>
      <Switch
        id={id}
        aria-describedby={`${id}-text`}
        checked={hideBots}
        onCheckedChange={setHideBots}
      />
    </div>
  );
}

/** Cómo se lee la app y qué guarda. Sigue a la cuenta a cualquier navegador. */
export function PreferencesSection() {
  return (
    <>
      <Section title="Lectura">
        <div>
          <TextSizeLine />
          <HideBotsLine />
        </div>
      </Section>
      <VisitedSection />
    </>
  );
}
