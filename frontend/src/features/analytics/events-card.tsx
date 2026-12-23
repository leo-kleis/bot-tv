import { useQuery } from '@tanstack/react-query';
import { Star, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Legend, Pie, PieChart } from 'recharts';

import { streamEventsQuery } from '@/api/analytics';
import { ChartContainer, ChartTooltip, ChartTooltipCard } from '@/components/ui/chart';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatNumber, formatPercent } from '@/lib/format';

import { ChartBody, ChartCard, TooltipLine } from './chart-card';
import { buildSegments, buildTimeline, metricUnit } from './events-model';
import { SegmentList, TimelineList } from './events-lists';
import { itemAt } from './helpers';
import { DOUGHNUT_HEIGHT_CLASS } from './layout';
import { useIntroAnimation } from './use-intro-animation';

type EventsTab = 'timeline' | 'summary';

function isEventsTab(value: string): value is EventsTab {
  return value === 'timeline' || value === 'summary';
}

// En ancho, el anillo queda a la izquierda y el desglose a la derecha.
const BODY_CLASS =
  'grid gap-4 @min-[720px]/view:grid-cols-[minmax(260px,340px)_minmax(0,1fr)] @min-[720px]/view:items-start @min-[720px]/view:gap-5';
const BREAKDOWN_CLASS =
  'max-h-55 min-h-0 overflow-y-auto border-t border-line-soft pt-2.5 @min-[720px]/view:max-h-72.5 @min-[720px]/view:border-t-0 @min-[720px]/view:border-l @min-[720px]/view:pt-0 @min-[720px]/view:pl-4 short:max-h-35 short:pt-1.5';

interface EventsCardProps {
  streamId: string;
  startedAt: string | null | undefined;
  refetchMs: number | false;
}

export function EventsCard({ streamId, startedAt, refetchMs }: EventsCardProps) {
  const query = useQuery({ ...streamEventsQuery(streamId), refetchInterval: refetchMs });
  const [tab, setTab] = useState<EventsTab>('timeline');
  const animation = useIntroAnimation();

  const segments = useMemo(
    () => (query.data ? buildSegments(query.data, startedAt) : []),
    [query.data, startedAt]
  );
  const timeline = useMemo(
    () => (query.data ? buildTimeline(query.data, segments, startedAt) : []),
    [query.data, segments, startedAt]
  );
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  const pieData = segments.map(segment => ({
    label: segment.label,
    count: segment.count,
    fill: segment.color,
  }));
  const summary = `Eventos del directo por tipo: ${segments
    .map(segment => `${segment.label}, ${formatNumber(segment.count)}`)
    .join('; ')}`;

  return (
    <ChartCard
      icon={Zap}
      iconClassName="text-warning"
      title="Eventos del directo"
      subtitle={total > 0 ? `${total} eventos registrados` : 'Distribución por tipo'}
      className="col-span-full"
    >
      <div className={BODY_CLASS}>
        <ChartBody
          pending={query.isLoading}
          error={query.data ? null : query.error}
          onRetry={() => void query.refetch()}
          empty={segments.length === 0}
          emptyIcon={Star}
          emptyText="Sin eventos especiales en esta sesión"
        >
          <ChartContainer label={summary} className={DOUGHNUT_HEIGHT_CLASS}>
            <PieChart accessibilityLayer={false}>
              <Legend
                verticalAlign="bottom"
                iconType="circle"
                iconSize={8}
                wrapperStyle={{ paddingTop: 8 }}
                formatter={(value: string) => <span className="text-foreground">{value}</span>}
              />
              <ChartTooltip
                content={({ active, activeIndex }) => {
                  const segment = active ? itemAt(segments, activeIndex) : undefined;
                  if (!segment) return null;
                  const share = formatPercent(total > 0 ? segment.count / total : 0);
                  return (
                    <ChartTooltipCard title={segment.label}>
                      <TooltipLine color={segment.color}>
                        {segment.count} ({share})
                      </TooltipLine>
                      {segment.metricTotal > 0 && (
                        <div>
                          Total: {formatNumber(segment.metricTotal)} {metricUnit(segment.eventType)}
                        </div>
                      )}
                      {segment.recentUsers.length > 0 && (
                        <div>Recientes: {segment.recentUsers.join(', ')}</div>
                      )}
                    </ChartTooltipCard>
                  );
                }}
              />
              <Pie
                data={pieData}
                dataKey="count"
                nameKey="label"
                innerRadius="66%"
                outerRadius="94%"
                startAngle={90}
                endAngle={-270}
                stroke="var(--secondary)"
                strokeWidth={2}
                {...animation}
              />
            </PieChart>
          </ChartContainer>
          <div className={BREAKDOWN_CLASS}>
            <Tabs
              value={tab}
              onValueChange={value => {
                if (isEventsTab(value)) setTab(value);
              }}
            >
              <TabsList aria-label="Vista de eventos del directo">
                <TabsTrigger value="timeline">Cronología ({timeline.length})</TabsTrigger>
                <TabsTrigger value="summary">Por tipo ({segments.length})</TabsTrigger>
              </TabsList>
              <TabsContent value="timeline">
                <TimelineList items={timeline} />
              </TabsContent>
              <TabsContent value="summary">
                <SegmentList segments={segments} />
              </TabsContent>
            </Tabs>
          </div>
        </ChartBody>
      </div>
    </ChartCard>
  );
}
