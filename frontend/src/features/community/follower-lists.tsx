import { UserMinus, UserPlus } from 'lucide-react';

import { useLive } from '@/live';
import { cn } from '@/lib/utils';

import { Section } from './section';

interface FollowerListProps {
  labels: readonly string[];
  /** Color del punto de cada fila. */
  dotClassName: string;
  name: string;
}

function FollowerList({ labels, dotClassName, name }: FollowerListProps) {
  return (
    <ul
      aria-label={name}
      tabIndex={0}
      className="flex max-h-60 flex-col gap-0.5 overflow-y-auto pr-1 [overflow-anchor:none]"
    >
      {labels.map((label, index) => (
        <li
          key={`${index}-${label}`}
          className="flex items-center gap-2 overflow-hidden border-b border-line-soft px-1 py-2 text-body-sm text-soft-foreground last:border-b-0 hover:text-foreground"
        >
          <span
            aria-hidden="true"
            className={cn('mr-1.5 size-1.5 shrink-0 rounded-full', dotClassName)}
          />
          <span className="truncate">{label}</span>
        </li>
      ))}
    </ul>
  );
}

/** Quienes empezaron y dejaron de seguir desde que se abrió la app. */
export function FollowerLists() {
  const newLabels = useLive(state => state.followers.newLabels);
  const lostLabels = useLive(state => state.followers.lostLabels);
  if (newLabels.length === 0 && lostLabels.length === 0) return null;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6 [--appear-from:2] phone:gap-4 short:gap-4">
      {newLabels.length > 0 && (
        <Section
          icon={UserPlus}
          title={`Nuevos (${newLabels.length})`}
          titleClassName="text-success"
        >
          <FollowerList labels={newLabels} dotClassName="bg-success" name="Nuevos seguidores" />
        </Section>
      )}
      {lostLabels.length > 0 && (
        <Section
          icon={UserMinus}
          title={`Dejaron de seguir (${lostLabels.length})`}
          titleClassName="text-destructive"
        >
          <FollowerList
            labels={lostLabels}
            dotClassName="bg-destructive"
            name="Dejaron de seguir"
          />
        </Section>
      )}
    </div>
  );
}
