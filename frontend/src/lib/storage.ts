import { useSyncExternalStore } from 'react';

interface StoredValue<T> {
  get: () => T;
  set: (value: T) => void;
  subscribe: (listener: () => void) => () => void;
}

/** Preferencia guardada en este navegador y compartida entre componentes y pestañas. */
function createStoredValue<T>(
  key: string,
  parse: (raw: string | null) => T,
  serialize: (value: T) => string
): StoredValue<T> {
  const listeners = new Set<() => void>();

  function read(): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      // Con el almacenamiento bloqueado se usa el valor por defecto.
      return null;
    }
  }

  let current = parse(read());

  function update(value: T): void {
    if (Object.is(value, current)) return;
    current = value;
    listeners.forEach(listener => listener());
  }

  // El navegador avisa solo de los cambios hechos en otras pestañas.
  window.addEventListener('storage', event => {
    if (event.key === key) update(parse(event.newValue));
  });

  return {
    get: () => current,
    set(value) {
      update(value);
      try {
        localStorage.setItem(key, serialize(value));
      } catch {
        // Sin espacio o bloqueado: el cambio vale hasta cerrar la app.
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function useStoredValue<T>(stored: StoredValue<T>): [T, (value: T) => void] {
  return [useSyncExternalStore(stored.subscribe, stored.get), stored.set];
}

export const TEXT_SIZE = { min: 12, max: 22, step: 0.5, default: 14.5 } as const;

/** Acota al rango permitido y al paso de medio píxel. */
export function clampTextSize(size: number): number {
  if (!Number.isFinite(size)) return TEXT_SIZE.default;
  const clamped = Math.min(TEXT_SIZE.max, Math.max(TEXT_SIZE.min, size));
  return Math.round(clamped / TEXT_SIZE.step) * TEXT_SIZE.step;
}

// Las claves son las de la versión anterior: así se conservan las preferencias guardadas.
const textSize = createStoredValue<number>(
  'font-size',
  raw => (raw ? clampTextSize(Number.parseFloat(raw)) : TEXT_SIZE.default),
  String
);
const hideBots = createStoredValue<boolean>('hide-bot-messages', raw => raw === 'true', String);
/** Lo de este navegador es de una cuenta. Sin esto, es lo que se eligió antes de que hubiera. */
const isOfAccount = createStoredValue<boolean>('reading-of-account', raw => raw === 'true', String);

function parseList(raw: string | null): readonly string[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(list) ? list.filter(item => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Llaves de acceso que tiene este equipo. El navegador no se lo dice a ninguna página, así que se
 * anota cuando se crea o se usa una. No son secretas: solo identifican a cada llave.
 */
const keysHere = createStoredValue<readonly string[]>('passkeys-here', parseList, JSON.stringify);

function applyTextSize(): void {
  document.documentElement.style.setProperty('--reading-size', `${textSize.get()}px`);
}

/** Aplica el tamaño de lectura guardado y lo mantiene al día. Se llama una vez, al iniciar. */
export function startTextSize(): void {
  applyTextSize();
  textSize.subscribe(applyTextSize);
}

export interface Reading {
  textSize: number;
  hideBots: boolean;
}

export const NOTHING_CHOSEN: Reading = { textSize: TEXT_SIZE.default, hideBots: false };

let onReadingChanged: ((reading: Reading) => void) | null = null;

function getReading(): Reading {
  return { textSize: textSize.get(), hideBots: hideBots.get() };
}

function reportReading(): void {
  isOfAccount.set(true);
  onReadingChanged?.(getReading());
}

/** Avisa de lo que la persona cambia aquí. Lo que cambia en otra pestaña lo avisa esa. */
export function watchReading(listener: (reading: Reading) => void): void {
  onReadingChanged = listener;
}

/** Deja lo que la cuenta tiene guardado, que manda sobre lo de este navegador. */
export function applyReading(reading: Reading): void {
  textSize.set(clampTextSize(reading.textSize));
  hideBots.set(reading.hideBots);
  isOfAccount.set(true);
}

/** Al salir: la próxima persona de este navegador no recibe lo de esta. */
export function forgetReading(): void {
  applyReading(NOTHING_CHOSEN);
}

/** Lo elegido en este navegador antes de que lo guardara una cuenta. null si nunca cambió nada. */
export function getEarlierReading(): Reading | null {
  if (isOfAccount.get()) return null;
  const reading = getReading();
  return reading.textSize !== TEXT_SIZE.default || reading.hideBots ? reading : null;
}

/** Tamaño del texto del chat y del agente, en px. */
export function useTextSize(): [number, (size: number) => void] {
  const [size, setSize] = useStoredValue(textSize);
  return [size, next => (setSize(next), reportReading())];
}

export function useKeysHere(): [readonly string[], (keys: readonly string[]) => void] {
  return useStoredValue(keysHere);
}

export function rememberKeysHere(...keys: string[]): void {
  keysHere.set([...new Set([...keysHere.get(), ...keys])]);
}

/** Ya no se sabe si queda alguna de las anotadas: al agregar otra, el equipo lo dirá. */
export function forgetKeyHere(key: string): void {
  if (keysHere.get().includes(key)) keysHere.set([]);
}

export function useHideBots(): [boolean, (hide: boolean) => void] {
  const [hide, setHide] = useStoredValue(hideBots);
  return [hide, next => (setHide(next), reportReading())];
}
