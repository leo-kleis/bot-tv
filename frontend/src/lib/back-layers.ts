/**
 * Panel, menú o ventana abierta que el botón atrás debe cerrar. Cada una agrega una entrada al
 * historial del navegador: al retroceder se cierra la de más arriba en vez de salir de la vista.
 */
interface BackLayer {
  close: () => void;
  /** Falso mientras no se puede cerrar: el botón atrás no hace nada. */
  canClose: () => boolean;
}

const layers: BackLayer[] = [];
let isWaitingForBack = false;
let isSyncScheduled = false;
let isListening = false;

/** Cuántas capas estaban abiertas en la entrada actual del historial. */
function depthInHistory(): number {
  const state: unknown = window.history.state;
  if (typeof state !== 'object' || state === null || !('layerDepth' in state)) return 0;
  return typeof state.layerDepth === 'number' ? state.layerDepth : 0;
}

/** React Router numera las entradas en `idx`: se mantiene la cuenta para no confundirlo. */
function pushEntry(layerDepth: number): void {
  const state: unknown = window.history.state;
  const previous = typeof state === 'object' && state !== null ? state : {};
  const index = 'idx' in previous && typeof previous.idx === 'number' ? previous.idx : 0;
  window.history.pushState({ ...previous, idx: index + 1, layerDepth }, '');
}

/** Iguala el historial a lo que está abierto. */
function sync(): void {
  isSyncScheduled = false;
  if (isWaitingForBack) return;
  const depth = depthInHistory();
  for (let next = depth + 1; next <= layers.length; next += 1) pushEntry(next);
  if (depth > layers.length) {
    isWaitingForBack = true;
    window.history.go(layers.length - depth);
  }
}

/** Espera a que terminen los cambios en curso: un menú que abre un panel reutiliza su entrada. */
function scheduleSync(): void {
  if (isSyncScheduled) return;
  isSyncScheduled = true;
  queueMicrotask(sync);
}

function handleBack(): void {
  if (isWaitingForBack) {
    isWaitingForBack = false;
  } else {
    while (layers.length > depthInHistory() && layers.at(-1)?.canClose()) layers.pop()?.close();
  }
  scheduleSync();
}

/** Registra algo abierto. Devuelve la función que lo da por cerrado. */
export function addBackLayer(close: () => void, canClose: () => boolean): () => void {
  if (!isListening) {
    isListening = true;
    window.addEventListener('popstate', handleBack);
  }
  const layer: BackLayer = { close, canClose };
  layers.push(layer);
  scheduleSync();
  return () => {
    const index = layers.indexOf(layer);
    if (index >= 0) layers.splice(index, 1);
    scheduleSync();
  };
}
