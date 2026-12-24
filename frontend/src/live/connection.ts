import { parseServerMessage } from './events';
import type { LiveAction } from './reducer';
import { dispatch, dispatchAll } from './store';

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 5000;
const RETRY_FACTOR = 1.3;
/** Pasado este tiempo sin respuesta, la interfaz se muestra como desconectada. */
const FIRST_CONNECTION_TIMEOUT_MS = 2500;
/** El servidor cierra así cuando la sesión de esta conexión terminó (gate.py). */
const SESSION_ENDED_CODE = 4401;

function socketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

/**
 * Mantiene abierta la conexión con el servidor: reintenta cada vez más lento, y de inmediato al
 * volver a la app o recuperar la red. Devuelve la función que la cierra.
 *
 * `onOutdated` se llama si, al volver a conectar, el servidor ya entrega otra versión de la app.
 *
 * `onSessionEnded` se llama si el servidor la cortó porque terminó la sesión. Si la rechaza al
 * abrirla, el navegador no dice por qué: `onRejected` lo averigua.
 */
export function openLiveConnection({
  onSessionEnded,
  onRejected,
  onOutdated,
}: {
  onSessionEnded: () => void;
  onRejected: () => void;
  onOutdated: () => void;
}): () => void {
  let socket: WebSocket | null = null;
  let retryDelay = FIRST_RETRY_MS;
  let retryTimer: number | undefined;
  let queue: LiveAction[] = [];
  let frame: number | undefined;
  /** Versión con que se abrió esta página: la del servidor al conectar por primera vez. */
  let ownBuild: string | null = null;

  // Los eventos se juntan por fotograma: un historial de cientos se dibuja una sola vez.
  function flush(): void {
    frame = undefined;
    const actions = queue;
    queue = [];
    dispatchAll(actions);
  }

  function enqueue(actions: readonly LiveAction[]): void {
    queue.push(...actions);
    frame ??= requestAnimationFrame(flush);
  }

  function receive(event: MessageEvent<unknown>): void {
    const message = parseServerMessage(String(event.data));
    if (!message) return;
    if (message.kind === 'reload') window.location.reload();
    else if (message.kind === 'history_end') enqueue([{ type: 'history/loaded' }]);
    else if (message.kind === 'hello') {
      ownBuild ??= message.build;
      if (message.build !== ownBuild) onOutdated();
    } else enqueue(message.events);
  }

  function connect(): void {
    window.clearTimeout(retryTimer);
    if (socket) return;

    const current = new WebSocket(socketUrl());
    let wasOpen = false;
    socket = current;
    current.onopen = () => {
      wasOpen = true;
      window.clearTimeout(firstTimeout);
      retryDelay = FIRST_RETRY_MS;
      dispatch({ type: 'connection/opened' });
    };
    current.onmessage = receive;
    current.onclose = event => {
      socket = null;
      dispatch({ type: 'connection/closed' });
      if (event.code === SESSION_ENDED_CODE) {
        onSessionEnded();
        return;
      }
      if (!wasOpen) onRejected();
      retryTimer = window.setTimeout(connect, retryDelay);
      retryDelay = Math.min(retryDelay * RETRY_FACTOR, MAX_RETRY_MS);
    };
  }

  function disconnect(): void {
    window.clearTimeout(retryTimer);
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onclose = null;
    socket.close();
    socket = null;
  }

  function retryNow(): void {
    if (socket) return;
    retryDelay = FIRST_RETRY_MS;
    connect();
  }

  function retryWhenVisible(): void {
    if (document.visibilityState === 'visible') retryNow();
  }

  const firstTimeout = window.setTimeout(() => {
    if (socket?.readyState !== WebSocket.OPEN) dispatch({ type: 'connection/closed' });
  }, FIRST_CONNECTION_TIMEOUT_MS);

  window.addEventListener('online', retryNow);
  // El navegador guarda en memoria la página que se deja, con su conexión abierta: cada recarga
  // ocuparía otro de los pocos lugares que el servidor permite.
  window.addEventListener('pagehide', disconnect);
  window.addEventListener('pageshow', retryNow);
  window.addEventListener('focus', retryNow);
  document.addEventListener('visibilitychange', retryWhenVisible);
  connect();

  return () => {
    window.clearTimeout(firstTimeout);
    if (frame !== undefined) cancelAnimationFrame(frame);
    window.removeEventListener('online', retryNow);
    window.removeEventListener('pagehide', disconnect);
    window.removeEventListener('pageshow', retryNow);
    window.removeEventListener('focus', retryNow);
    document.removeEventListener('visibilitychange', retryWhenVisible);
    disconnect();
  };
}
