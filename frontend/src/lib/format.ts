/** Configuración regional de números y fechas de la interfaz. */
export const APP_LOCALE = 'es-CL';

const DAY_MS = 86_400_000;
const DAYS_PER_MONTH = 30.44;
const DAYS_PER_YEAR = 365.25;
const THOUSAND = 1000;

const numberFormat = new Intl.NumberFormat(APP_LOCALE);
const percentFormat = new Intl.NumberFormat(APP_LOCALE, {
  style: 'percent',
  maximumFractionDigits: 1,
});
const dateTimeFormat = new Intl.DateTimeFormat(APP_LOCALE, {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

type DateInput = string | null | undefined;

function parseDate(iso: DateInput): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** 12345 -> "12.345" */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** 0.256 -> "25,6 %" */
export function formatPercent(ratio: number): string {
  return percentFormat.format(ratio);
}

/** 1530 -> "1.5k"; para contadores angostos. */
export function formatCompact(value: number): string {
  return value >= THOUSAND ? `${(value / THOUSAND).toFixed(1)}k` : String(value);
}

const dayFormat = new Intl.DateTimeFormat(APP_LOCALE, {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** "23-12-2026" en hora local. */
export function formatDay(iso: DateInput): string {
  const date = parseDate(iso);
  return date ? dayFormat.format(date) : '';
}

/** "18:48" en hora local; vacío si la fecha no es válida. */
export function formatTime(iso: DateInput): string {
  const date = parseDate(iso);
  return date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : '';
}

/** "18:48:05" en hora local. */
export function formatTimeWithSeconds(iso: DateInput): string {
  const date = parseDate(iso);
  return date ? `${formatTime(iso)}:${pad(date.getSeconds())}` : '';
}

/** "23/12" */
export function formatDayMonth(iso: DateInput): string {
  const date = parseDate(iso);
  return date ? `${pad(date.getDate())}/${pad(date.getMonth() + 1)}` : '';
}

/** "23/12/26, 18:48" */
export function formatShortDateTime(iso: DateInput): string {
  const date = parseDate(iso);
  if (!date) return '';
  return `${formatDayMonth(iso)}/${pad(date.getFullYear() % 100)}, ${formatTime(iso)}`;
}

/** "23/12/26 18:48:05" */
export function formatExactDateTime(iso: DateInput): string {
  const date = parseDate(iso);
  if (!date) return '—';
  return `${formatDayMonth(iso)}/${pad(date.getFullYear() % 100)} ${formatTimeWithSeconds(iso)}`;
}

/** "23-12-2026, 18:48" */
export function formatDate(iso: DateInput): string {
  const date = parseDate(iso);
  return date ? dateTimeFormat.format(date) : '';
}

const DAYS_IN_YEAR = 365;
const MONTHS_IN_YEAR = 12;

/** Un plazo en meses si calza con años, y si no en días: "12 meses", "90 días". */
export function formatDays(days: number): string {
  if (days >= DAYS_IN_YEAR && days % DAYS_IN_YEAR === 0) {
    return `${(days / DAYS_IN_YEAR) * MONTHS_IN_YEAR} meses`;
  }
  return days === 1 ? '1 día' : `${days} días`;
}

/** Tiempo entre dos fechas en su unidad mayor: "10 días", "3 meses". Sin fin, cuenta hasta ahora. */
export function formatElapsed(fromIso: DateInput, toIso?: DateInput): string {
  const from = parseDate(fromIso);
  if (!from) return '';
  const to = toIso ? parseDate(toIso) : new Date();
  if (!to) return '';
  const days = Math.floor((to.getTime() - from.getTime()) / DAY_MS);
  if (days < 0) return '';
  if (days < 1) return 'menos de un día';
  if (days < DAYS_PER_MONTH) return days === 1 ? '1 día' : `${days} días`;
  if (days < DAYS_PER_YEAR) {
    const months = Math.floor(days / DAYS_PER_MONTH);
    return months === 1 ? '1 mes' : `${months} meses`;
  }
  const years = Math.floor(days / DAYS_PER_YEAR);
  return years === 1 ? '1 año' : `${years} años`;
}

/** 5025 -> "01:23:45" */
export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  return `${pad(hours)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}

/** Como `URL.parse`, que falta en navegadores que la app todavía admite (Safari 16.4 y Chrome 111). */
export function parseUrl(address: string): URL | null {
  try {
    return new URL(address);
  } catch {
    return null;
  }
}

/** La dirección si es http(s); null si no se puede usar en un enlace o imagen. */
export function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const parsed = parseUrl(url);
  return parsed && (parsed.protocol === 'https:' || parsed.protocol === 'http:')
    ? parsed.href
    : null;
}

type Rgb = readonly [number, number, number];

const FALLBACK_COLOR = 'var(--highlight)';
const MAX_SATURATION = 0.72;
const MIN_LIGHTNESS = 0.68;
const MAX_LIGHTNESS = 0.8;

const colorCache = new Map<string, string>();
const MAX_CACHED_COLORS = 2000;

/** Tono y saturación (0 a 1) de un color, sin su luminosidad. */
function hueAndSaturation([red, green, blue]: Rgb): { hue: number; saturation: number } {
  const [r, g, b] = [red / 255, green / 255, blue / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const range = max - min;
  if (range === 0) return { hue: 0, saturation: 0 };

  const lightness = (max + min) / 2;
  const saturation = range / (lightness > 0.5 ? 2 - max - min : max + min);
  let sector: number;
  if (max === r) sector = (g - b) / range + (g < b ? 6 : 0);
  else if (max === g) sector = (b - r) / range + 2;
  else sector = (r - g) / range + 4;
  return { hue: sector / 6, saturation };
}

function lightnessOf([red, green, blue]: Rgb): number {
  return (Math.max(red, green, blue) + Math.min(red, green, blue)) / 2 / 255;
}

/** Color de un usuario de Twitch ajustado para leerse sobre fondo oscuro. */
export function readableColor(rgb: Rgb | null | undefined): string {
  if (!rgb) return FALLBACK_COLOR;
  const key = rgb.join();
  const cached = colorCache.get(key);
  if (cached) return cached;

  const { hue, saturation } = hueAndSaturation(rgb);
  const s = Math.min(saturation, MAX_SATURATION);
  const l = Math.min(MAX_LIGHTNESS, Math.max(MIN_LIGHTNESS, lightnessOf(rgb)));
  const color = `hsl(${(hue * 360).toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%)`;

  if (colorCache.size >= MAX_CACHED_COLORS) colorCache.clear();
  colorCache.set(key, color);
  return color;
}
