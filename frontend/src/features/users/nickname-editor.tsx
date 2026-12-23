import { useMutation } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { setNickname, type UserDetail } from '@/api/users';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { notify } from '@/live';

import { InlineError, ProfileSection } from './profile-section';
import { type ProfileUser, userLabel } from './profile-user';
import { useApplyUserChange } from './use-profile-cache';

interface NicknameEditorProps {
  user: ProfileUser;
  detail: UserDetail | undefined;
}

export function NicknameEditor({ user, detail }: NicknameEditorProps) {
  const applyChange = useApplyUserChange(user.username);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');
  // Con el detalle ya cargado manda él; antes, lo que trae la persona.
  const nickname = detail ? detail.nickname : user.nickname;

  const save = useMutation({
    mutationFn: () => setNickname({ username: user.username, nickname: draft }),
    onSuccess: saved => {
      applyChange({ nickname: saved.nickname });
      setIsEditing(false);
      notify.success(`Apodo de ${userLabel(user)} actualizado.`);
    },
    onError: error => notify.error(error.message),
  });

  function startEditing(): void {
    setDraft(nickname ?? '');
    save.reset();
    setIsEditing(true);
  }

  function stopEditing(): void {
    save.reset();
    setIsEditing(false);
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    save.mutate();
  }

  return (
    <ProfileSection
      title="Apodo en la app"
      aside={
        !isEditing && (
          <Button variant="secondary" size="sm" onClick={startEditing}>
            <Pencil aria-hidden="true" />
            Editar
          </Button>
        )
      }
    >
      {isEditing ? (
        <form className="flex min-w-0 gap-2" onSubmit={submit}>
          <Input
            className="h-9 flex-1 rounded-lg px-2.5 text-body-sm"
            value={draft}
            placeholder="Sin apodo"
            aria-label="Apodo en la app"
            disabled={save.isPending}
            onChange={event => setDraft(event.target.value)}
          />
          <Button type="submit" size="sm" className="min-h-9 px-3" disabled={save.isPending}>
            {save.isPending ? <Spinner aria-label="Guardando" /> : 'Guardar'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-9 px-3"
            disabled={save.isPending}
            onClick={stopEditing}
          >
            Cancelar
          </Button>
        </form>
      ) : (
        <p className="text-body text-soft-foreground">
          {nickname ? (
            <strong>{nickname}</strong>
          ) : (
            <em className="text-muted-foreground">Sin apodo asignado</em>
          )}
        </p>
      )}
      {save.error && <InlineError>{save.error.message}</InlineError>}
    </ProfileSection>
  );
}
