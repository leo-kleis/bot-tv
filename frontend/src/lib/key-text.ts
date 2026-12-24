/** Largo máximo de una clave que se copia de otro sitio. */
export const MAX_KEY_LENGTH = 200;
export const NO_SPACES = 'No lleva espacios: cópiala otra vez.';

export function hasSpaces(text: string): boolean {
  return /\s/.test(text);
}
