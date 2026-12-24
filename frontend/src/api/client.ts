import { z } from 'zod';

import { endSession } from '@/lib/leave';

const NETWORK_ERROR = 'No hay conexión con el servidor.';
const UNEXPECTED_DATA = 'El servidor respondió con datos inesperados.';

const NO_SESSION_CODE = 'no_session';

/** Fallo de una consulta, con un mensaje listo para mostrar. `status` es 0 si no hubo respuesta. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    message: string,
    readonly status: number,
    /** Qué falló, para las pantallas que hacen algo distinto según el motivo. */
    readonly code: string | null = null,
    /** Desde cuándo se puede volver a intentar. */
    readonly until: string | null = null
  ) {
    super(message);
  }
}

/** Todas las respuestas de /api/ usan este sobre: { ok, data } o { ok: false, error }. */
const envelopeSchema = z.object({
  ok: z.boolean(),
  data: z.unknown().optional(),
  error: z.string().optional(),
  code: z.string().optional(),
  until: z.string().nullish(),
});

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** undefined si no es JSON, como la página de error de un proxy: la respuesta llegó, no es la red. */
async function readBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/** Espera una respuesta. Un corte de la red llega como `ApiError`. */
async function orNetworkError<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    // Una consulta cancelada no es un fallo: TanStack Query la reconoce por su tipo.
    if (isAbort(error)) throw error;
    throw new ApiError(NETWORK_ERROR, 0);
  }
}

/** Los datos del sobre, o el fallo que trae. */
async function openEnvelope(response: Response): Promise<unknown> {
  const envelope = envelopeSchema.safeParse(await orNetworkError(readBody(response)));
  if (response.ok && envelope.success && envelope.data.ok) return envelope.data.data;
  const failure = envelope.success ? envelope.data : undefined;
  if (failure?.code === NO_SESSION_CODE) endSession();
  throw new ApiError(
    failure?.error ?? `Error del servidor (HTTP ${response.status}).`,
    response.status,
    failure?.code,
    failure?.until
  );
}

async function request<S extends z.ZodType>(
  path: string,
  schema: S,
  init: RequestInit
): Promise<z.output<S>> {
  const response = await orNetworkError(fetch(path, init));
  const parsed = schema.safeParse(await openEnvelope(response));
  if (!parsed.success) {
    console.warn(`Respuesta inesperada de ${path}`, z.prettifyError(parsed.error));
    throw new ApiError(UNEXPECTED_DATA, response.status);
  }
  return parsed.data;
}

/** Arma la dirección con sus parámetros; los vacíos no se envían. */
export function withQuery(
  path: string,
  params: Record<string, string | number | null | undefined>
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export function apiGet<S extends z.ZodType>(
  path: string,
  schema: S,
  signal?: AbortSignal
): Promise<z.output<S>> {
  return request(path, schema, { signal: signal ?? null });
}

function toPost(body: Record<string, unknown>): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export function apiPost<S extends z.ZodType>(
  path: string,
  body: Record<string, unknown>,
  schema: S
): Promise<z.output<S>> {
  return request(path, schema, toPost(body));
}

/** Pide un archivo. Si algo falla, el servidor responde con el sobre de siempre. */
export async function apiDownload(path: string, body: Record<string, unknown> = {}): Promise<Blob> {
  const response = await orNetworkError(fetch(path, toPost(body)));
  if (!response.ok) await openEnvelope(response);
  return orNetworkError(response.blob());
}

/** Lee un servicio externo (emotes). Si falla, la app sigue sin esos datos. */
export async function getExternal(url: string, signal?: AbortSignal): Promise<unknown> {
  try {
    const response = await fetch(url, { signal: signal ?? null });
    return response.ok ? await response.json() : null;
  } catch (error) {
    if (isAbort(error)) throw error;
    return null;
  }
}

/** Lista tolerante: descarta los elementos que no cumplen el esquema en vez de perderla completa. */
export function listOf<S extends z.ZodType>(item: S, label: string) {
  return z.array(z.unknown()).transform(raw => {
    const valid: z.output<S>[] = [];
    for (const element of raw) {
      const parsed = item.safeParse(element);
      if (parsed.success) valid.push(parsed.data);
      else console.warn(`Se descartó un elemento de ${label}`, z.prettifyError(parsed.error));
    }
    return valid;
  });
}

/** Para respuestas cuyo contenido no se usa. */
export const ignoredSchema = z.unknown();
