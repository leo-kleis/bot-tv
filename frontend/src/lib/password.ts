/** Lo que pide el servidor (passwords.py). */
export const MIN_PASSWORD_LENGTH = 15;

/** Cuenta caracteres como el servidor: una "ñ" o un emoji son uno. */
export function isLongEnough(password: string): boolean {
  return [...password.normalize('NFC')].length >= MIN_PASSWORD_LENGTH;
}
