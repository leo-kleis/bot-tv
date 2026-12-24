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

/** Tamaño del texto del chat y del agente, en px. */
export function useTextSize(): [number, (size: number) => void] {
  return useStoredValue(textSize);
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
  return useStoredValue(hideBots);
}
