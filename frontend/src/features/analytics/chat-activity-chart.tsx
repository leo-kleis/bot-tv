import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MessageCircleMore, MessagesSquare } from 'lucide-react';
import { memo, useId, useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceArea, XAxis, YAxis } from 'recharts';

import {
  type AnalyticsChannel,
  CHAT_INTERVALS,
  type ChatBucket,
  type ChatInterval,
  chatActivityQuery,
} from '@/api/analytics';
import { SelectField } from '@/components/select-field';
import { ChartContainer, ChartTooltip, ChartTooltipCard } from '@/components/ui/chart';
import { formatExactDateTime, formatNumber, formatTime } from '@/lib/format';

import { ChartBarsContext } from './bar-context';
import { ChartBar } from './bar-shape';
import { useBarNavigation } from './bar-navigation';
import { ChartBody, ChartCard, TooltipLine } from './chart-card';
import { itemAt, messagesText, MS_PER_MINUTE } from './helpers';
import { AXIS_TITLE_STYLE, CHART_HEIGHT_CLASS, CHART_MARGIN, GRID_STROKE } from './layout';
import type { MessagesSelection } from './selection';
import { useIntroAnimation } from './use-intro-animation';

const SERIES_COLOR = 'var(--ring)';
const BAR_CLASS = 'fill-ring/65 stroke-ring hover:fill-ring';
const HATCH_SIZE = 8;
const INTERVAL_OPTIONS = CHAT_INTERVALS.map(minutes => ({
  value: String(minutes),
  label: `${minutes} min`,
}));

interface Bucket {
  start: string;
  end: string;
  /** "18:05 - 18:10" */
  range: string;
  count: number;
  uniqueChatters: number;
  /** Nadie estaba escuchando: su cero no dice que el chat estuviera callado. */
  isUnheard: boolean;
  streamMinute: number | null;
  /** Nombre de la barra para lectores de pantalla. */
  openLabel: string;
}

function toBuckets(data: readonly ChatBucket[], interval: ChatInterval): Bucket[] {
  return data.map(item => {
    const endMs = Date.parse(item.bucket_start) + interval * MS_PER_MINUTE;
    const end = Number.isNaN(endMs) ? '' : new Date(endMs).toISOString();
    const start = formatTime(item.bucket_start);
    const endTime = formatTime(end);
    const range = endTime ? `${start} - ${endTime}` : start;
    return {
      start: item.bucket_start,
      end,
      range,
      count: item.message_count,
      uniqueChatters: item.unique_chatters,
      isUnheard: item.heard_minutes === 0 && item.message_count === 0,
      streamMinute: item.stream_minute ?? null,
      openLabel: `Ver mensajes de ${range} (${messagesText(item.message_count)})`,
    };
  });
}

function summaryLabel(buckets: readonly Bucket[], interval: ChatInterval): string {
  const peak = buckets.reduce<Bucket | undefined>(
    (max, bucket) => (max && max.count >= bucket.count ? max : bucket),
    undefined
  );
  if (!peak) return 'Actividad del chat';
  const unheard = buckets.filter(bucket => bucket.isUnheard).length;
  const gaps =
    unheard > 0 ? `. Sin datos en ${unheard} de ${formatNumber(buckets.length)} intervalos` : '';
  return `Mensajes cada ${interval} min. Máximo: ${formatNumber(peak.count)} a las ${formatTime(peak.start)}${gaps}`;
}

interface Span {
  first: string;
  last: string;
}

/** Los tramos seguidos sin escuchar, cada uno con su primer y último intervalo. */
function unheardSpans(buckets: readonly Bucket[]): Span[] {
  const spans: Span[] = [];
  let open: Span | null = null;
  for (const { start, isUnheard } of buckets) {
    if (!isUnheard) {
      open = null;
    } else if (open) {
      open.last = start;
    } else {
      open = { first: start, last: start };
      spans.push(open);
    }
  }
  return spans;
}

function parseInterval(value: string): ChatInterval {
  return CHAT_INTERVALS.find(minutes => String(minutes) === value) ?? CHAT_INTERVALS[0];
}

/** Memorizado: Recharts crea de nuevo sus barras cada vez que se dibuja. */
const ActivityBars = memo(function ActivityBars({
  buckets,
  interval,
}: {
  buckets: Bucket[];
  interval: ChatInterval;
}) {
  const animation = useIntroAnimation();
  const hatchId = `unheard-${useId().replaceAll(':', '')}`;
  return (
    <BarChart data={buckets} margin={CHART_MARGIN} accessibilityLayer={false}>
      <defs>
        <pattern
          id={hatchId}
          width={HATCH_SIZE}
          height={HATCH_SIZE}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line y2={HATCH_SIZE} className="stroke-muted-foreground/45" strokeWidth={2} />
        </pattern>
      </defs>
      <CartesianGrid stroke={GRID_STROKE} />
      {unheardSpans(buckets).map(span => (
        <ReferenceArea
          key={span.first}
          x1={span.first}
          x2={span.last}
          fill={`url(#${hatchId})`}
          fillOpacity={1}
        />
      ))}
      <XAxis
        dataKey="start"
        tickFormatter={(value: string) => formatTime(value)}
        tickLine={false}
        axisLine={false}
        minTickGap={12}
        height={40}
        label={{
          value: `Intervalo agrupado (${interval} min)`,
          position: 'insideBottom',
          offset: 0,
        }}
      />
      <YAxis
        tickLine={false}
        axisLine={false}
        allowDecimals={false}
        width={56}
        label={{
          value: 'Mensajes enviados',
          angle: -90,
          position: 'insideLeft',
          style: AXIS_TITLE_STYLE,
        }}
      />
      <ChartTooltip
        cursor={false}
        content={({ active, activeIndex }) => {
          const bucket = active ? itemAt(buckets, activeIndex) : undefined;
          if (!bucket) return null;
          return (
            <ChartTooltipCard
              title={`Hora: ${bucket.range}${bucket.streamMinute != null ? ` (Min ${bucket.streamMinute})` : ''}`}
            >
              {bucket.isUnheard ? (
                <TooltipLine>Sin datos del chat</TooltipLine>
              ) : (
                <TooltipLine color={SERIES_COLOR}>
                  Mensajes: {bucket.count}
                  {bucket.uniqueChatters > 0 && ` · ${bucket.uniqueChatters} chatters únicos`}
                </TooltipLine>
              )}
            </ChartTooltipCard>
          );
        }}
      />
      <Bar dataKey="count" maxBarSize={32} shape={ChartBar} {...animation} />
    </BarChart>
  );
});

interface ChatActivityChartProps {
  channelId: AnalyticsChannel;
  streamId: string;
  interval: ChatInterval;
  onIntervalChange: (interval: ChatInterval) => void;
  onSelect: (selection: MessagesSelection) => void;
  refetchMs: number | false;
}

export function ChatActivityChart({
  channelId,
  streamId,
  interval,
  onIntervalChange,
  onSelect,
  refetchMs,
}: ChatActivityChartProps) {
  // Mientras llega otro intervalo se siguen viendo las barras anteriores.
  const query = useQuery({
    ...chatActivityQuery(channelId, streamId, interval),
    refetchInterval: refetchMs,
    placeholderData: keepPreviousData,
  });
  const buckets = useMemo(() => toBuckets(query.data ?? [], interval), [query.data, interval]);

  // Con las barras de otro intervalo en pantalla, sus horas no coinciden con el selector.
  const labels = buckets.map(bucket =>
    bucket.count > 0 && bucket.end !== '' && !query.isPlaceholderData ? bucket.openLabel : null
  );
  const navigation = useBarNavigation(labels, index => {
    const bucket = buckets[index];
    if (!bucket) return;
    onSelect({
      streamId,
      title: `Mensajes del intervalo ${bucket.range}`,
      subtitle: `${formatExactDateTime(bucket.start)} — ${formatExactDateTime(bucket.end)}`,
      since: bucket.start,
      until: bucket.end,
      userId: null,
    });
  });

  return (
    <ChartCard
      icon={MessageCircleMore}
      iconClassName="text-event-prediction"
      title="Actividad del chat"
      subtitle={`Mensajes cada ${interval} min`}
      hint={
        buckets.some(bucket => bucket.isUnheard)
          ? 'Selecciona una barra para ver sus mensajes. Lo rayado no tiene datos'
          : 'Selecciona una barra para ver sus mensajes'
      }
      control={
        <SelectField
          options={INTERVAL_OPTIONS}
          value={String(interval)}
          onValueChange={value => onIntervalChange(parseInterval(value))}
          label="Intervalo de agrupación del chat"
          size="sm"
          className="w-full"
        />
      }
    >
      <ChartBody
        pending={query.isLoading}
        error={query.data ? null : query.error}
        onRetry={() => void query.refetch()}
        empty={buckets.length === 0}
        emptyIcon={MessagesSquare}
        emptyText="Sin actividad registrada en el chat"
      >
        <ChartBarsContext
          value={{
            className: BAR_CLASS,
            barProps: navigation.barProps,
            restoreFocus: navigation.restoreFocus,
          }}
        >
          <ChartContainer
            label={summaryLabel(buckets, interval)}
            className={CHART_HEIGHT_CLASS}
            {...navigation.containerProps}
          >
            <ActivityBars buckets={buckets} interval={interval} />
          </ChartContainer>
        </ChartBarsContext>
      </ChartBody>
    </ChartCard>
  );
}
