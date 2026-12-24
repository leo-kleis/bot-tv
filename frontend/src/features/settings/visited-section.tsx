import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';

import {
  forgetPerson,
  rememberPerson,
  saveVisitPreferences,
  VISIT_PREFERENCES_KEY,
  type VisitPreferences,
  visitPreferencesQuery,
} from '@/api/channels';
import { ActionButton } from '@/components/action-button';
import { Field } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { LineButton, Section, SettingLine } from '@/components/section';
import { SelectField } from '@/components/select-field';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { ErrorState } from '@/components/view-states';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { formatDate, formatDays } from '@/lib/format';
import { notify } from '@/live';

const TERMS = ['7', '30', '90'] as const;

function ForgetForm() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const forget = useMutation({
    mutationFn: forgetPerson,
    onSuccess: ({ name: shown }) => {
      setName('');
      notify.success(`Borramos lo que escribió ${shown}. No se guardará más.`);
      return queryClient.invalidateQueries({ queryKey: VISIT_PREFERENCES_KEY });
    },
  });
  function submit(event: FormEvent): void {
    event.preventDefault();
    if (name.trim() && !forget.isPending) forget.mutate(name.trim());
  }
  return (
    <form className="grid gap-3 border-t pt-4" onSubmit={submit}>
      {forget.error && <Notice tone="error">{forget.error.message}</Notice>}
      <Field
        label="Olvidar a alguien"
        placeholder="Usuario de Twitch"
        hint="Se borra lo que escribió en tu canal y en otros, y su apodo. No se puede deshacer."
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={name}
        onChange={event => setName(event.target.value)}
      />
      <ActionButton
        type="submit"
        variant="destructive"
        isPending={forget.isPending}
        pendingLabel="Borrando..."
        blocked={!name.trim()}
      >
        Borrar y olvidar
      </ActionButton>
    </form>
  );
}

function ForgottenDialog({
  people,
  open,
  onClose,
}: {
  people: VisitPreferences['forgotten'];
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const remember = useMutation({
    mutationFn: rememberPerson,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: VISIT_PREFERENCES_KEY }),
    onError: error => notify.error(error.message),
  });
  useBackToClose(open, onClose);
  return (
    <Dialog open={open} onOpenChange={isOpen => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader className="shrink-0">
          <DialogTitle>Personas olvidadas</DialogTitle>
          <DialogDescription>Pidieron que no se guarde lo que escriben.</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-5 phone:p-3.5 short:p-3.5">
          {people.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">Ninguna.</p>
          ) : (
            <div>
              {people.map(person => (
                <SettingLine
                  key={person.user_id}
                  title={person.name ?? `Usuario ${person.user_id}`}
                  value={`Desde el ${formatDate(person.since)}`}
                >
                  <LineButton
                    variant="ghost"
                    aria-label={`Volver a guardar lo de ${person.name ?? person.user_id}`}
                    blocked={remember.isPending}
                    onClick={() => remember.mutate(person.user_id)}
                  >
                    Volver a guardar
                  </LineButton>
                </SettingLine>
              ))}
            </div>
          )}
          <ForgetForm />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function describePeople(count: number): string {
  if (count === 0) return 'Nadie ha pedido que no se guarde lo que escribe';
  if (count === 1) return '1 persona pidió que no se guarde lo que escribe';
  return `${count} personas pidieron que no se guarde lo que escriben`;
}

/** Qué queda de los canales ajenos, y de quién no queda nada. */
export function VisitedSection() {
  const queryClient = useQueryClient();
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const preferences = useQuery(visitPreferencesQuery());
  const save = useMutation({
    mutationFn: saveVisitPreferences,
    onMutate: change => {
      const { queryKey } = visitPreferencesQuery();
      const before = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, old => old && { ...old, ...change });
      return { before };
    },
    onError: (error, _change, kept) => {
      queryClient.setQueryData(visitPreferencesQuery().queryKey, kept?.before);
      notify.error(error.message);
    },
  });

  if (preferences.isError) {
    return (
      <Section title="Chat de otros canales">
        <ErrorState
          message={preferences.error.message}
          onRetry={() => void preferences.refetch()}
        />
      </Section>
    );
  }
  const { is_saving: isSaving = true, days = 30, forgotten = [] } = preferences.data ?? {};
  return (
    <Section title="Chat de otros canales">
      <div aria-busy={preferences.isPending}>
        <div className="flex items-center gap-4 pt-1 pb-3.5">
          <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
            <span className="block text-body font-semibold">Guardar lo que se escribe</span>
            <span id={`${id}-text`} className="block text-body-sm text-muted-foreground">
              Mientras lo tienes abierto. Solo tú lo ves, y si se borra en Twitch, se borra aquí.
            </span>
          </label>
          <Switch
            id={id}
            aria-describedby={`${id}-text`}
            checked={isSaving}
            disabled={preferences.isPending}
            onCheckedChange={next => save.mutate({ is_saving: next, days })}
          />
        </div>
        <SettingLine title="Borrar después de" value="Lo de tu propio canal no vence.">
          <SelectField
            label="Borrar después de"
            className="w-36"
            options={TERMS.map(value => ({ value, label: formatDays(Number(value)) }))}
            value={TERMS.find(value => Number(value) === days) ?? ''}
            disabled={preferences.isPending || !isSaving}
            onValueChange={value => save.mutate({ is_saving: isSaving, days: Number(value) })}
          />
        </SettingLine>
        <SettingLine title="Personas olvidadas" value={describePeople(forgotten.length)}>
          <LineButton
            variant="secondary"
            aria-label="Ver las personas olvidadas"
            blocked={preferences.isPending}
            onClick={() => setIsOpen(true)}
          >
            Ver
          </LineButton>
        </SettingLine>
      </div>
      <ForgottenDialog people={forgotten} open={isOpen} onClose={() => setIsOpen(false)} />
    </Section>
  );
}
