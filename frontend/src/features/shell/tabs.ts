import { Bot, ChartLine, type LucideIcon, MessagesSquare, Tv, Users } from 'lucide-react';

import { PATHS } from '@/lib/paths';

export interface MainTab {
  path: string;
  label: string;
  icon: LucideIcon;
}

export const MAIN_TABS: readonly MainTab[] = [
  { path: PATHS.chat, label: 'Chat', icon: MessagesSquare },
  { path: PATHS.stream, label: 'Stream', icon: Tv },
  { path: PATHS.analytics, label: 'Analíticas', icon: ChartLine },
  { path: PATHS.community, label: 'Comunidad', icon: Users },
  { path: PATHS.agent, label: 'Agente', icon: Bot },
];
