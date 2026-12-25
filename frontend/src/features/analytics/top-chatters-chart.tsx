import { useQuery } from '@tanstack/react-query';
import { Trophy, Users } from 'lucide-react';
import { memo, useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';

import { type AnalyticsChannel, type TopChatter, topChattersQuery } from '@/api/analytics';
import { ChartContainer, ChartTooltip, ChartTooltipCard } from '@/components/ui/chart';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

import { ChartBarsContext } from './bar-context';
import { ChartBar } from './bar-shape';
import { useBarNavigation } from './bar-navigation';
import { ChartBody, ChartCard, TooltipLine } from './chart-card';
import { itemAt, messagesText, personName } from './helpers';
import { CHART_HEIGHT_CLASS, CHART_MARGIN, GRID_STROKE } from './layout';
import type { MessagesSelection } from './selection';
import { useIntroAnimation } from './use-intro-animation';

const SERIES_COLOR = 'var(--primary)';
const BAR_CLASS = 'fill-primary/75 stroke-primary hover:fill-ring';
// Los nombres de la izquierda se leen en el color del texto, no en el de los ejes.
const NAME_TICK_CLASS =
  '[&_.recharts-yAxis_.recharts-cartesian-axis-tick-value]:fill-foreground [&_.recharts-yAxis_.recharts-cartesian-axis-tick-value]:font-medium';
const MAX_NAME_CHARS = 22;
const NAME_CHAR_WIDTH = 6.4;
const NAME_AXIS_PADDING = 10;
const MIN_NAME_AXIS_WIDTH = 56;

interface Chatter {
  userId: string;
  username: string;
  name: string;
  count: number;
}

function toChatters(data: readonly TopChatter[]): Chatter[] {
  return data
    .map(item => ({
      userId: item.user_id,
      username: item.username,
      name: personName(item),
      count: item.msg_count,
    }))
    .sort((a, b) => b.count - a.count);
}

function shortName(name: string): string {
  return name.length > MAX_NAME_CHARS ? `${name.slice(0, MAX_NAME_CHARS - 1)}…` : name;
}

/** Memorizado: Recharts crea de nuevo sus barras cada vez que se dibuja. */
const ChatterBars = memo(function ChatterBars({ chatters }: { chatters: Chatter[] }) {
  const animation = useIntroAnimation();
  const nameById = new Map(chatters.map(chatter => [chatter.userId, chatter.name]));
  const longestName = Math.min(
    MAX_NAME_CHARS,
    chatters.reduce((max, chatter) => Math.max(max, chatter.name.length), 0)
  );
  const nameAxisWidth = Math.max(
    MIN_NAME_AXIS_WIDTH,
    Math.round(longestName * NAME_CHAR_WIDTH + NAME_AXIS_PADDING)
  );
  return (
    <BarChart data={chatters} layout="vertical" margin={CHART_MARGIN} accessibilityLayer={false}>
      <CartesianGrid stroke={GRID_STROKE} horizontal={false} />
      <XAxis
        type="number"
        tickLine={false}
        axisLine={false}
        allowDecimals={false}
        height={40}
        label={{ value: 'Cantidad de mensajes', position: 'insideBottom', offset: 0 }}
      />
      <YAxis
        type="category"
        dataKey="userId"
        tickLine={false}
        axisLine={false}
        width={nameAxisWidth}
        interval={0}
        tickFormatter={(userId: string) => shortName(nameById.get(userId) ?? userId)}
      />
      <ChartTooltip
        cursor={false}
        content={({ active, activeIndex }) => {
          const chatter = active ? itemAt(chatters, activeIndex) : undefined;
          if (!chatter) return null;
          return (
            <ChartTooltipCard title={`Usuario: ${chatter.name}`}>
              <TooltipLine color={SERIES_COLOR}>Mensajes enviados: {chatter.count}</TooltipLine>
            </ChartTooltipCard>
          );
        }}
      />
      <Bar dataKey="count" maxBarSize={20} shape={ChartBar} {...animation} />
    </BarChart>
  );
});

interface TopChattersChartProps {
  channelId: AnalyticsChannel;
  streamId: string;
  onSelect: (selection: MessagesSelection) => void;
  refetchMs: number | false;
}

export function TopChattersChart({
  channelId,
  streamId,
  onSelect,
  refetchMs,
}: TopChattersChartProps) {
  const query = useQuery({
    ...topChattersQuery(channelId, streamId),
    refetchInterval: refetchMs,
  });
  const chatters = useMemo(() => toChatters(query.data ?? []), [query.data]);

  // Sin directo elegido no hay a quién abrirle los mensajes.
  const labels = chatters.map(chatter =>
    streamId !== '' && chatter.userId !== ''
      ? `Ver mensajes de ${chatter.name} (${messagesText(chatter.count)})`
      : null
  );
  const navigation = useBarNavigation(labels, index => {
    const chatter = chatters[index];
    if (!chatter) return;
    const count = messagesText(chatter.count);
    const showHandle = chatter.name.toLowerCase() !== chatter.username.toLowerCase();
    onSelect({
      streamId,
      title: `Mensajes de ${chatter.name}`,
      subtitle: showHandle
        ? `@${chatter.username} · ${count} en la sesión`
        : `${count} en la sesión`,
      since: null,
      until: null,
      userId: chatter.userId,
    });
  });

  const summary = `Mensajes por usuario: ${chatters
    .map(chatter => `${chatter.name}, ${formatNumber(chatter.count)}`)
    .join('; ')}`;

  return (
    <ChartCard
      icon={Trophy}
      iconClassName="text-warning"
      title="Top 10 chatters"
      subtitle="Mensajes por usuario"
      hint="Selecciona una barra para ver sus mensajes"
    >
      <ChartBody
        pending={query.isLoading}
        error={query.data ? null : query.error}
        onRetry={() => void query.refetch()}
        empty={chatters.length === 0}
        emptyIcon={Users}
        emptyText="Sin datos de participación en esta sesión"
      >
        <ChartBarsContext
          value={{
            className: BAR_CLASS,
            barProps: navigation.barProps,
            restoreFocus: navigation.restoreFocus,
          }}
        >
          <ChartContainer
            label={summary}
            className={cn(CHART_HEIGHT_CLASS, NAME_TICK_CLASS)}
            {...navigation.containerProps}
          >
            <ChatterBars chatters={chatters} />
          </ChartContainer>
        </ChartBarsContext>
      </ChartBody>
    </ChartCard>
  );
}
