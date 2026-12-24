import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, KeyRound, ShieldAlert } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';

import { agentModelsQuery, agentUsageQuery, switchAgentModel } from '@/api/agent';
import {
  PREFERENCES_KEY,
  preferencesQuery,
  removeGeminiKey,
  saveGeminiKey,
} from '@/api/preferences';
import { ActionButton } from '@/components/action-button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Field } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { OutsideLink } from '@/components/outside-pieces';
import { LineButton, Section, SettingLine } from '@/components/section';
import { SelectField } from '@/components/select-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorState, LoadingState } from '@/components/view-states';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { focusFirstField } from '@/lib/focus';
import { formatDate } from '@/lib/format';
import { hasSpaces, NO_SPACES } from '@/lib/key-text';
import { notify } from '@/live';

const KEYS_URL = 'https://aistudio.google.com/apikey';
const TERMS_URL = 'https://ai.google.dev/gemini-api/terms';
const MAX_GEMINI_KEY_LENGTH = 512;

function KeyForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [key, setKey] = useState('');
  const save = useMutation({
    mutationFn: saveGeminiKey,
    onSuccess: async () => {
      notify.success('Clave guardada. El agente ya puede responder.');
      await queryClient.invalidateQueries({ queryKey: PREFERENCES_KEY });
      void queryClient.invalidateQueries({ queryKey: agentUsageQuery().queryKey });
      onDone();
    },
  });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (key && !hasSpaces(key) && !save.isPending) save.mutate(key);
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      <Field
        label="Clave de Gemini"
        type="password"
        // "off" no basta: el navegador pondría aquí la contraseña de la app.
        autoComplete="new-password"
        maxLength={MAX_GEMINI_KEY_LENGTH}
        required
        value={key}
        error={hasSpaces(key) ? NO_SPACES : null}
        hint={<OutsideLink href={KEYS_URL}>Crear una en Google AI Studio</OutsideLink>}
        onChange={event => setKey(event.target.value.trim())}
      />
      <ActionButton
        type="submit"
        isPending={save.isPending}
        pendingLabel="Comprobando con Google..."
        blocked={!key || hasSpaces(key)}
      >
        Guardar
      </ActionButton>
    </form>
  );
}

function KeyLine({ savedAt }: { savedAt: string | null }) {
  const queryClient = useQueryClient();
  const [isTyping, setIsTyping] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const mainButton = useRef<HTMLButtonElement>(null);
  const close = () => setIsTyping(false);
  useBackToClose(isTyping, close);
  const remove = useMutation({
    mutationFn: removeGeminiKey,
    onSuccess: async () => {
      notify.success('Clave quitada.');
      await queryClient.invalidateQueries({ queryKey: PREFERENCES_KEY });
      // "Quitar" desaparece con la clave.
      mainButton.current?.focus();
    },
    onError: error => notify.error(error.message),
  });

  return (
    <SettingLine
      icon={<KeyRound />}
      title="Clave de Gemini"
      value={
        savedAt ? `Definida el ${formatDate(savedAt)}` : 'Sin ella, el agente no puede responder'
      }
    >
      {savedAt && (
        <LineButton
          variant="ghost"
          aria-label="Quitar la clave de Gemini"
          blocked={remove.isPending}
          onClick={() => setIsAsking(true)}
        >
          Quitar
        </LineButton>
      )}
      <LineButton
        ref={mainButton}
        variant={savedAt ? 'secondary' : 'default'}
        aria-label={savedAt ? 'Reemplazar la clave de Gemini' : 'Agregar la clave de Gemini'}
        onClick={() => setIsTyping(true)}
      >
        {savedAt ? 'Reemplazar' : 'Agregar'}
      </LineButton>
      <Dialog open={isTyping} onOpenChange={isOpen => !isOpen && close()}>
        <DialogContent onOpenAutoFocus={focusFirstField}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{savedAt ? 'Reemplazar la clave' : 'Agregar tu clave'}</DialogTitle>
            <DialogDescription>
              Google pide tener 18 años. Con una clave gratis puede leer y usar lo que se le envía.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-5 phone:p-3.5 short:p-3.5">
            <KeyForm onDone={close} />
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={isAsking}
        tone="warning"
        title="¿Quitar la clave de Gemini?"
        description="El agente deja de responder hasta que agregues otra."
        confirmLabel="Quitar"
        onConfirm={() => {
          // Antes de seguir se puede pedir confirmar quién es, en otra ventana.
          setIsAsking(false);
          remove.mutate();
        }}
        onCancel={() => setIsAsking(false)}
      />
    </SettingLine>
  );
}

function ModelLine() {
  const queryClient = useQueryClient();
  const { data: models = [] } = useQuery(agentModelsQuery());
  // Lo dice el bot en marcha: sin canal conectado todavía no hay ninguno.
  const { data: usage } = useQuery(agentUsageQuery());
  const change = useMutation({
    mutationFn: switchAgentModel,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: agentUsageQuery().queryKey }),
    onError: error => notify.error(error.message),
  });
  return (
    <SettingLine
      icon={<Bot />}
      title="Modelo"
      value={usage ? 'El que responde tus consultas' : 'Se elige con tu canal conectado'}
    >
      <SelectField
        className="w-52 phone:w-full"
        label="Modelo"
        options={models.map(model => ({ value: model.name, label: model.display_name }))}
        value={change.isPending ? change.variables : (usage?.model ?? '')}
        disabled={!usage || models.length === 0}
        onValueChange={model => {
          if (!change.isPending && model !== usage?.model) change.mutate(model);
        }}
      />
    </SettingLine>
  );
}

/** Con qué clave y qué modelo responde el agente de esta cuenta. */
export function AgentSection() {
  const { data, error, refetch } = useQuery(preferencesQuery());
  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <LoadingState>Cargando...</LoadingState>;
  return (
    <Section title="Agente">
      <div>
        <KeyLine savedAt={data.gemini_key_saved_at} />
        <ModelLine />
      </div>
      <Alert className="mt-1 px-3.5 py-2.5">
        <ShieldAlert aria-hidden="true" />
        <AlertDescription className="text-body-sm text-soft-foreground">
          <p>
            Para responder, el agente le envía a Google tu pregunta y lo que necesite de tu canal,
            como nombres y mensajes del chat. Con una clave gratis, Google puede leerlo y usarlo
            para mejorar sus productos, y pide no mandar datos personales. Con una de pago, no.{' '}
            <OutsideLink href={TERMS_URL}>Condiciones de Gemini</OutsideLink>
          </p>
        </AlertDescription>
      </Alert>
    </Section>
  );
}
