import { type ReactElement, useState } from 'react';

import { ProfileSession } from './profile-session';
import type { ProfileUser } from './profile-user';

interface UserProfileDrawerProps {
  /** El panel está abierto mientras no sea null. */
  user: ProfileUser | null;
  onClose: () => void;
}

interface Shown {
  /** El último perfil abierto: se sigue mostrando mientras el panel se cierra. */
  user: ProfileUser | null;
  isOpen: boolean;
  /** Sube cada vez que se abre un perfil: el anterior no deja nada atrás. */
  session: number;
}

/**
 * Perfil de una persona del canal: apodo, roles, moderación e historial. Carga sus propios datos,
 * muestra sus propios avisos y se cierra con Escape, el botón atrás, su botón y tocando fuera.
 */
export function UserProfileDrawer({ user, onClose }: UserProfileDrawerProps): ReactElement {
  const [shown, setShown] = useState<Shown>({ user, isOpen: user !== null, session: 0 });

  // `user` pasa a null antes de que termine la animación de salida. Se ajusta al dibujar y no en
  // un efecto, para no dibujar ni un cuadro con el perfil anterior.
  const isOpen = user !== null;
  if (isOpen !== shown.isOpen || (user && user !== shown.user)) {
    const isNewProfile = isOpen && (!shown.isOpen || user.username !== shown.user?.username);
    setShown({
      user: user ?? shown.user,
      isOpen,
      session: isNewProfile ? shown.session + 1 : shown.session,
    });
  }

  if (!shown.user) return <></>;
  return <ProfileSession key={shown.session} user={shown.user} open={isOpen} onClose={onClose} />;
}
