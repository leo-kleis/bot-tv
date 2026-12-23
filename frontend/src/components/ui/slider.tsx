import * as React from 'react';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { Slider as SliderPrimitive } from '@animate-ui/react/primitives/radix-ui';

// Names of the thumbs of a range when thumbLabels does not give them (PAT-012).
const RANGE_THUMB_NAMES = ['mínimo', 'máximo'];

// One accessible name per thumb (PAT-012): thumbLabels[index] when given; otherwise one thumb takes
// the slider's name, and each thumb of a range adds its part to it ("Precio, mínimo"). With
// aria-labelledby the thumb is named by that label followed by its own part.
function sliderThumbName(
  index: number,
  count: number,
  id: string,
  label: { 'aria-label'?: string; 'aria-labelledby'?: string },
  thumbLabels: string[] | undefined
): { 'aria-label'?: string; 'aria-labelledby'?: string } {
  const own = thumbLabels?.[index];
  if (own) return { 'aria-label': own };
  if (count === 1)
    return {
      'aria-label': label['aria-label'],
      'aria-labelledby': label['aria-labelledby'],
    };
  const part = count === 2 ? (RANGE_THUMB_NAMES[index] ?? '') : `valor ${index + 1} de ${count}`;
  if (label['aria-labelledby'])
    return {
      'aria-labelledby': `${label['aria-labelledby']} ${id}`,
      'aria-label': part,
    };
  if (label['aria-label']) return { 'aria-label': `${label['aria-label']}, ${part}` };
  return { 'aria-label': part.charAt(0).toUpperCase() + part.slice(1) };
}

// When a click on the track moves the value, the range and the thumb glide in --duration-quick
// with the standard easing (MOT-020), not on Animate UI's spring; a drag follows the
// pointer.
const SLIDER_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.standard],
} satisfies React.ComponentProps<typeof SliderPrimitive.Thumb>['transition'];

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  thumbLabels,
  getValueText,
  onValueChange,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  /** One accessible name per thumb, in order ("Desde", "Hasta"); a range defaults to the slider's name plus "mínimo" and "máximo" (PAT-012). */
  thumbLabels?: string[];
  /** What a screen reader says for a thumb's value when the number alone is not enough ("$25.000", "3 de 5 pasos"); it becomes that thumb's aria-valuetext (PAT-012). */
  getValueText?: (value: number, index: number) => string;
}) {
  const thumbId = React.useId();
  const _values = React.useMemo(
    () => (Array.isArray(value) ? value : Array.isArray(defaultValue) ? defaultValue : [min]),
    [value, defaultValue, min]
  );

  // The values the thumbs show now, also when the slider keeps its own state: getValueText reads them.
  const [liveValues, setLiveValues] = React.useState(_values);
  const shownValues = Array.isArray(value) ? value : liveValues;

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      onValueChange={next => {
        setLiveValues(next);
        onValueChange?.(next);
      }}
      className={cn(
        'relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col',
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative grow overflow-hidden rounded-full bg-foreground/15 data-horizontal:h-1.5 data-horizontal:w-full data-vertical:h-full data-vertical:w-1"
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          transition={SLIDER_TRANSITION}
          className="absolute bg-control select-none data-horizontal:h-full data-vertical:w-full"
        />
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          id={`${thumbId}-${index}`}
          {...sliderThumbName(index, _values.length, `${thumbId}-${index}`, props, thumbLabels)}
          aria-valuetext={getValueText?.(shownValues[index] ?? min, index)}
          key={index}
          transition={SLIDER_TRANSITION}
          className="relative block size-4 shrink-0 rounded-full border border-ring bg-ring ring-ring transition-[color,box-shadow] select-none after:absolute after:-inset-2 hover:ring-3 active:ring-3 disabled:pointer-events-none disabled:opacity-50"
        />
      ))}
    </SliderPrimitive.Root>
  );
}

export { Slider };
