import type { Device } from '@/api/me';

/** Cómo entró: "con Twitch". */
export const SIGN_IN_METHODS: Record<Device['method'], string> = {
  password: 'con contraseña',
  twitch: 'con Twitch',
  passkey: 'con llave de acceso',
  link: 'al confirmar el correo',
  install: 'al instalar la app',
};
