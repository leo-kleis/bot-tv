import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

import { InlineError, ProfileSection } from './profile-section';
import type { EditableRole, RoleValues } from './use-role-editor';

const ROLE_SWITCHES: readonly { role: EditableRole; label: string }[] = [
  { role: 'is_moderator', label: 'Moderador' },
  { role: 'is_vip', label: 'VIP' },
  { role: 'is_bot', label: 'Bot de chat' },
];

interface RolesSectionProps {
  roles: RoleValues;
  isSyncing: boolean;
  isSaving: boolean;
  error: string | null;
  onChange: (role: EditableRole, value: boolean) => void;
  onSave: () => void;
}

export function RolesSection({
  roles,
  isSyncing,
  isSaving,
  error,
  onChange,
  onSave,
}: RolesSectionProps) {
  const isBusy = isSyncing || isSaving;
  return (
    <ProfileSection
      title="Gestión de roles"
      aside={
        isSyncing && (
          <span
            role="status"
            className="flex items-center gap-1.5 text-micro text-muted-foreground"
          >
            <Spinner role="presentation" aria-hidden="true" className="size-3" />
            Sincronizando...
          </span>
        )
      }
    >
      <div className="flex flex-col gap-2.5 short:gap-1.5">
        {ROLE_SWITCHES.map(({ role, label }) => (
          <Label
            key={role}
            className={cn(
              'justify-between text-body-sm text-foreground',
              isBusy ? 'cursor-not-allowed' : 'cursor-pointer',
              isSyncing && 'opacity-60'
            )}
          >
            {label}
            <Switch
              checked={roles[role]}
              disabled={isBusy}
              onCheckedChange={value => onChange(role, value)}
            />
          </Label>
        ))}
      </div>
      <Button className="mt-1 w-full" disabled={isBusy} onClick={onSave}>
        {isBusy && <Spinner aria-hidden="true" />}
        {isSyncing ? 'Sincronizando roles...' : isSaving ? 'Guardando...' : 'Guardar roles'}
      </Button>
      {error && <InlineError>{error}</InlineError>}
    </ProfileSection>
  );
}
