/** Lo que acepta el servidor (accounts/emails.py): por ahora, solo Gmail y con sus reglas. */
const DOMAIN = '@gmail.com';
const MIN_NAME_LENGTH = 6;
const MAX_NAME_LENGTH = 30;
export const MAX_EMAIL_LENGTH = 254;

const NAME = /^[a-z0-9.]+$/i;
/** Lo que sigue a un "+": Gmail lo entrega en el mismo correo. */
const TAG = /^\+[a-z0-9._+-]+$/i;
const MISPLACED_DOT = /^\.|\.$|\.\./;

/** Qué está mal en un correo; null si sirve. */
export function describeEmailProblem(email: string): string | null {
  if (!email.toLowerCase().endsWith(DOMAIN)) {
    return `Por ahora solo se aceptan correos de ${DOMAIN}.`;
  }
  const local = email.slice(0, -DOMAIN.length);
  const [name = ''] = local.split('+');
  const tag = local.slice(name.length);
  if (!NAME.test(name) || (tag && !TAG.test(tag))) {
    return `Antes de ${DOMAIN} solo van letras sin tilde, números y puntos.`;
  }
  if (MISPLACED_DOT.test(name)) {
    return 'El punto no va al principio, al final ni dos veces seguidas.';
  }
  if (name.length < MIN_NAME_LENGTH || name.length > MAX_NAME_LENGTH) {
    return `Antes de ${DOMAIN} van de ${MIN_NAME_LENGTH} a ${MAX_NAME_LENGTH} caracteres.`;
  }
  return email.length > MAX_EMAIL_LENGTH ? 'Es demasiado largo.' : null;
}

export function isAllowedEmail(email: string): boolean {
  return describeEmailProblem(email) === null;
}
