import { create } from 'zustand';

import { type LiveAction, reduce } from './reducer';
import { createInitialState, type LiveState } from './state';

/** Estado en vivo. Cada componente lee solo su parte: `useLive(state => state.stream.online)`. */
export const useLive = create<LiveState>()(createInitialState);

/** Aplica varios cambios y redibuja una sola vez. */
export function dispatchAll(actions: readonly LiveAction[]): void {
  useLive.setState(state => actions.reduce(reduce, state));
}

export function dispatch(action: LiveAction): void {
  dispatchAll([action]);
}

/** Avisos breves sobre la cabecera. */
export const notify = {
  success: (message: string) => dispatch({ type: 'toast/added', kind: 'success', message }),
  error: (message: string) => dispatch({ type: 'toast/added', kind: 'error', message }),
  moderation: (message: string) => dispatch({ type: 'toast/added', kind: 'moderation', message }),
};
