import { useQuery } from '@tanstack/react-query';
import { ChartArea, ChartLine } from 'lucide-react';
import { useId, useMemo } from 'react';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';

import { type AnalyticsChannel, type ViewerPoint, viewersTimelineQuery } from '@/api/analytics';
import { ChartContainer, ChartTooltip, ChartTooltipCard } from '@/components/ui/chart';
import { formatNumber, formatTimeWithSeconds } from '@/lib/format';

import { ChartBody, ChartCard, TooltipLine } from './chart-card';
import { itemAt, MS_PER_MINUTE } from './helpers';
import { AXIS_TITLE_STYLE, CHART_HEIGHT_CLASS, CHART_MARGIN, GRID_STROKE } from './layout';
import { useIntroAnimation } from './use-intro-animation';

const MAX_POINTS_WITH_DOTS = 50;
const SERIES_COLOR = 'var(--ring)';

interface ViewersPoint {
  minute: number;
  /** null: ese minuto no se vio. La curva se corta ahí. */
  viewers: number | null;
  time: string;
}

/** El minuto del directo de cada punto: el que trae el servidor o, si falta, el que sale de su hora. */
function toPoints(
  data: readonly ViewerPoint[],
  startedAt: string | null | undefined
): ViewersPoint[] {
  const firstPoint = data[0];
  const startMs = new Date(startedAt ?? firstPoint?.recorded_at ?? '').getTime();
  return data.map(point => {
    const fromTime = Math.max(
      0,
      Math.round((new Date(point.recorded_at).getTime() - startMs) / MS_PER_MINUTE)
    );
    return {
      minute: point.stream_minute ?? (Number.isNaN(fromTime) ? 0 : fromTime),
      viewers: point.viewer_count,
      time: formatTimeWithSeconds(point.recorded_at),
    };
  });
}

function summaryLabel(points: readonly ViewersPoint[]): string {
  const seen = points.flatMap(({ minute, viewers }) =>
    viewers === null ? [] : [{ minute, viewers }]
  );
  const last = seen.at(-1);
  const peak = seen.reduce((max, point) => (max.viewers >= point.viewers ? max : point), {
    minute: 0,
    viewers: -1,
  });
  if (!last) return 'Evolución de espectadores';
  const missing = points.length - seen.length;
  const gaps = missing > 0 ? `. Sin datos en ${formatNumber(missing)} minutos` : '';
  return `Espectadores por minuto. Máximo: ${formatNumber(peak.viewers)} en el minuto ${peak.minute}. Último: ${formatNumber(last.viewers)}${gaps}`;
}

interface ViewersChartProps {
  channelId: AnalyticsChannel;
  streamId: string;
  startedAt: string | null | undefined;
  refetchMs: number | false;
}

export function ViewersChart({ channelId, streamId, startedAt, refetchMs }: ViewersChartProps) {
  const query = useQuery({
    ...viewersTimelineQuery(channelId, streamId),
    refetchInterval: refetchMs,
  });
  const points = useMemo(() => toPoints(query.data ?? [], startedAt), [query.data, startedAt]);
  const animation = useIntroAnimation();
  const gradientId = `viewers-fill-${useId().replaceAll(':', '')}`;

  return (
    <ChartCard
      icon={ChartArea}
      iconClassName="text-ring"
      title="Evolución de espectadores"
      subtitle="Por minuto del directo"
      className="col-span-full"
    >
      <ChartBody
        pending={query.isLoading}
        error={query.data ? null : query.error}
        onRetry={() => void query.refetch()}
        empty={points.length === 0}
        emptyIcon={ChartLine}
        emptyText="Sin registros de espectadores en esta sesión"
      >
        <ChartContainer label={summaryLabel(points)} className={CHART_HEIGHT_CLASS}>
          <AreaChart data={points} margin={CHART_MARGIN} accessibilityLayer={false}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES_COLOR} stopOpacity={0.35} />
                <stop offset="100%" stopColor={SERIES_COLOR} stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={GRID_STROKE} />
            <XAxis
              dataKey="minute"
              tickLine={false}
              axisLine={false}
              minTickGap={12}
              height={40}
              label={{
                value: 'Tiempo transcurrido en el directo (min)',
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
                value: 'Espectadores',
                angle: -90,
                position: 'insideLeft',
                style: AXIS_TITLE_STYLE,
              }}
            />
            <ChartTooltip
              cursor={{ stroke: GRID_STROKE }}
              content={({ active, activeIndex }) => {
                const point = active ? itemAt(points, activeIndex) : undefined;
                if (!point) return null;
                return (
                  <ChartTooltipCard
                    title={`Minuto ${point.minute}${point.time ? ` (${point.time})` : ''}`}
                  >
                    {point.viewers === null ? (
                      <TooltipLine>Sin datos</TooltipLine>
                    ) : (
                      <TooltipLine color={SERIES_COLOR}>Espectadores: {point.viewers}</TooltipLine>
                    )}
                  </ChartTooltipCard>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey="viewers"
              stroke={SERIES_COLOR}
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              dot={
                points.length > MAX_POINTS_WITH_DOTS
                  ? false
                  : { r: 2, fill: SERIES_COLOR, stroke: 'var(--foreground)', strokeWidth: 1.5 }
              }
              activeDot={{ r: 6, fill: SERIES_COLOR, stroke: 'var(--foreground)', strokeWidth: 2 }}
              {...animation}
            />
          </AreaChart>
        </ChartContainer>
      </ChartBody>
    </ChartCard>
  );
}
