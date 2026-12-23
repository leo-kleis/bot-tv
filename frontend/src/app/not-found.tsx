import { Compass } from 'lucide-react';
import { Link } from 'react-router';

import { EmptyState } from '@/components/view-states';
import { PATHS } from '@/lib/paths';

export function NotFound() {
  return (
    <EmptyState icon={Compass}>
      Esta dirección no existe. <Link to={PATHS.chat}>Ir al chat</Link>
    </EmptyState>
  );
}
