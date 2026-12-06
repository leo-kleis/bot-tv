/**
 * chartTheme.js — Paleta, utilidades de formato y configuración base para gráficos con Chart.js
 * Basado en las variables CSS del proyecto (variables.css).
 */

/**
 * Formatea un timestamp ISO en hora local de 24h con formato DD/MM/AA HH:MM:SS.
 * @param {string | null | undefined} iso
 * @returns {string}
 */
export function formatShortDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  const secs = String(d.getSeconds()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${mins}:${secs}`;
}

/**
 * Valor de una variable de variables.css (la única fuente de los colores de los gráficos).
 * @param {string} name
 * @returns {string}
 */
export function cssVar(name) {
  if (typeof window === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * Color de variables.css con opacidad, como rgba() para el canvas de Chart.js.
 * Acepta variables en hex (#rgb, #rrggbb) o rgb()/rgba().
 * @param {string} name
 * @param {number} alpha
 * @returns {string}
 */
export function cssVarAlpha(name, alpha) {
  const value = cssVar(name);
  let channels;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1];
    channels = [0, 2, 4].map(i => parseInt(digits.slice(i, i + 2), 16));
  } else {
    channels = (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  }
  if (channels.length < 3) return value;
  return `rgba(${channels.join(', ')}, ${alpha})`;
}

export function getChartTheme() {
  return {
    primary: cssVar('--accent'),
    accent: cssVar('--accent-dim'),
    accentGlow: cssVar('--accent-glow'),
    accentText: cssVar('--accent-text'),
    bgCard: cssVar('--surface2-solid'),
    surface: cssVar('--surface'),
    surface2: cssVar('--surface2'),
    surface3: cssVar('--surface3'),
    borderColor: cssVar('--border'),
    borderLight: cssVar('--border-light'),
    textMain: cssVar('--text'),
    textMuted: cssVar('--text-muted'),
    online: cssVar('--online'),
    warning: cssVar('--warning'),
    danger: cssVar('--danger'),
    success: cssVar('--success'),
    fontFamily: cssVar('--font'),
    // Paleta de eventos del directo
    alertSub: cssVar('--alert-sub'),
    alertCheer: cssVar('--alert-cheer'),
    alertPoints: cssVar('--alert-points'),
    alertRaid: cssVar('--alert-raid'),
    alertPrediction: cssVar('--alert-prediction'),
    alertGiftSub: cssVar('--c-green-723'),
  };
}

export function createAreaGradient(ctx, colorStart, colorEnd, height = 260) {
  if (!ctx || typeof ctx.createLinearGradient !== 'function') {
    return colorStart;
  }
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, colorStart);
  gradient.addColorStop(1, colorEnd);
  return gradient;
}

export function getBaseChartOptions(overrides = {}) {
  const theme = getChartTheme();

  const base = {
    responsive: true,
    maintainAspectRatio: false,
    animation: {
      duration: 400,
      easing: 'easeOutQuart',
    },
    layout: {
      padding: {
        top: 8,
        bottom: 4,
        left: 4,
        right: 8,
      },
    },
    plugins: {
      legend: {
        display: false,
        labels: {
          color: theme.textMuted,
          font: {
            family: theme.fontFamily,
            size: 11,
          },
        },
      },
      tooltip: {
        enabled: true,
        backgroundColor: cssVarAlpha('--surface-solid', 0.95),
        titleColor: theme.textMain,
        bodyColor: cssVar('--text-2'),
        borderColor: theme.borderColor,
        borderWidth: 1,
        padding: 10,
        cornerRadius: 8,
        displayColors: true,
        boxPadding: 4,
        titleFont: {
          family: theme.fontFamily,
          weight: '600',
          size: 12,
        },
        bodyFont: {
          family: theme.fontFamily,
          size: 12,
        },
      },
    },
    scales: {
      x: {
        grid: {
          color: cssVarAlpha('--c-white', 0.04),
          drawBorder: false,
        },
        ticks: {
          color: theme.textMuted,
          font: {
            family: theme.fontFamily,
            size: 11,
          },
          maxRotation: 0,
          autoSkip: true,
          autoSkipPadding: 12,
        },
        border: {
          display: false,
        },
      },
      y: {
        beginAtZero: true,
        grid: {
          color: cssVarAlpha('--c-white', 0.04),
          drawBorder: false,
        },
        ticks: {
          color: theme.textMuted,
          font: {
            family: theme.fontFamily,
            size: 11,
          },
          precision: 0,
        },
        border: {
          display: false,
        },
      },
    },
  };

  // Fusión superficial y de plugins/scales si se especifican
  const merged = { ...base, ...overrides };
  if (overrides.plugins) {
    merged.plugins = {
      ...base.plugins,
      ...overrides.plugins,
      tooltip: { ...base.plugins.tooltip, ...overrides.plugins.tooltip },
      legend: { ...base.plugins.legend, ...overrides.plugins.legend },
    };
  }
  if (overrides.scales) {
    merged.scales = {
      ...base.scales,
      ...overrides.scales,
      ...(overrides.scales.x
        ? {
            x: {
              ...base.scales.x,
              ...overrides.scales.x,
              grid: { ...base.scales.x.grid, ...overrides.scales.x.grid },
              ticks: { ...base.scales.x.ticks, ...overrides.scales.x.ticks },
              border: { ...base.scales.x.border, ...overrides.scales.x.border },
            },
          }
        : {}),
      ...(overrides.scales.y
        ? {
            y: {
              ...base.scales.y,
              ...overrides.scales.y,
              grid: { ...base.scales.y.grid, ...overrides.scales.y.grid },
              ticks: { ...base.scales.y.ticks, ...overrides.scales.y.ticks },
              border: { ...base.scales.y.border, ...overrides.scales.y.border },
            },
          }
        : {}),
    };
  }
  return merged;
}
