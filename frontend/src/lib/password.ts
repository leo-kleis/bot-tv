/** Lo que pide el servidor (accounts/passwords.py). */
export const MIN_PASSWORD_LENGTH = 15;
export const MAX_PASSWORD_LENGTH = 256;

const SYMBOL = /[\p{P}\p{S}]/u;
/** Caracteres de control y espacios que no son el de la barra: no se ven al escribirlos. */
const INVISIBLE = /\p{C}|(?! )\p{Z}/u;

export interface PasswordRules {
  hasLength: boolean;
  hasSymbol: boolean;
  isVisible: boolean;
}

/** Qué cumple una contraseña de lo que se puede saber sin preguntar al servidor. */
export function checkPassword(password: string): PasswordRules {
  // Cuenta caracteres como el servidor: una "ñ" o un emoji son uno.
  const length = [...password.normalize('NFC')].length;
  return {
    hasLength: length >= MIN_PASSWORD_LENGTH && length <= MAX_PASSWORD_LENGTH,
    hasSymbol: SYMBOL.test(password),
    isVisible: !INVISIBLE.test(password),
  };
}

export function isValidPassword(password: string): boolean {
  return Object.values(checkPassword(password)).every(Boolean);
}
