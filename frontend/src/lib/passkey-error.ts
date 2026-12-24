import { WebAuthnError } from '@simplewebauthn/browser';

/** El equipo no crea otra: ya tiene una de la cuenta. */
export function isAlreadyHere(error: Error): boolean {
  return (
    error instanceof WebAuthnError && error.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'
  );
}

/** Qué decir cuando no se pudo usar o crear una llave de acceso. */
export function describePasskeyError(error: Error, isCreating = false): string {
  if (isAlreadyHere(error)) return 'Este equipo ya tiene una llave de tu cuenta.';
  // El navegador responde lo mismo si se cancela, si se acaba el tiempo o si no hay ninguna llave.
  if (error instanceof WebAuthnError || error.name === 'NotAllowedError') {
    return isCreating ? 'No se creó la llave de acceso.' : 'No se usó ninguna llave de acceso.';
  }
  return error.message;
}
