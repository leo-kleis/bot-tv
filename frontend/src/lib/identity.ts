import { create } from 'zustand';

/** Código con que el servidor pide confirmar quién es antes de un cambio delicado. */
const NOT_CONFIRMED_CODE = 'not_confirmed';

interface Question {
  confirmed: () => void;
  cancelled: () => void;
}

interface IdentityState {
  question: Question | null;
}

const useIdentityStore = create<IdentityState>()(() => ({ question: null }));

/** La pregunta pendiente, para la ventana que la muestra. */
export function useIdentityQuestion(): Question | null {
  return useIdentityStore(state => state.question);
}

/** Una sola pregunta para todos los cambios que la esperen a la vez. */
let pendingQuestion: Promise<void> | null = null;

function askIdentity(): Promise<void> {
  pendingQuestion ??= new Promise<void>((resolve, reject) => {
    useIdentityStore.setState({
      question: {
        confirmed: resolve,
        cancelled: () => reject(new Error('No se hizo el cambio: faltó confirmar que eres tú.')),
      },
    });
  }).finally(() => {
    pendingQuestion = null;
    useIdentityStore.setState({ question: null });
  });
  return pendingQuestion;
}

function isNotConfirmed(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === NOT_CONFIRMED_CODE;
}

/**
 * Hace un cambio delicado. Si el servidor pide confirmar quién es, abre la ventana y lo repite: quien
 * llama no tiene que saber que eso pasó.
 */
export async function withIdentity<T>(change: () => Promise<T>): Promise<T> {
  try {
    return await change();
  } catch (error) {
    if (!isNotConfirmed(error)) throw error;
    await askIdentity();
    return change();
  }
}
