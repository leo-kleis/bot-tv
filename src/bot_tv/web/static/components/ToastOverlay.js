import { html, useEffect } from 'preact-setup';
import { getEventDetails } from './event-config.js';

/** @typedef {import('/static/state/types.js').AppDispatch} AppDispatch */
/** @typedef {import('/static/state/types.js').ToastItem} ToastItem */

const TOAST_AUTO_DISMISS_MS = 6000;

const DANGER_STYLE = { icon: 'fa-circle-exclamation', tone: 'danger', label: 'Error' };
const SUCCESS_STYLE = { icon: 'fa-circle-check', tone: 'success', label: 'Listo' };
const WARNING_STYLE = { icon: 'fa-triangle-exclamation', tone: 'warning', label: 'Aviso' };
const NEW_FOLLOWER_STYLE = { icon: 'fa-heart', tone: 'success', label: 'Nuevo seguidor' };

/** @type {Record<string, { icon: string, tone: string, label: string }>} */
const TOAST_STYLES = {
  api_error: DANGER_STYLE,
  error: DANGER_STYLE,
  danger: DANGER_STYLE,
  warning: WARNING_STYLE,
  api_success: SUCCESS_STYLE,
  success: SUCCESS_STYLE,
  mod_action: SUCCESS_STYLE,
  follower_new: NEW_FOLLOWER_STYLE,
  twitch_follow: NEW_FOLLOWER_STYLE,
  follower_lost: { icon: 'fa-heart-crack', tone: 'danger', label: 'Seguidor perdido' },
};

/**
 * @param {ToastItem} toast
 * @returns {{ icon: string, tone: string, label: string }}
 */
function getToastStyle(toast) {
  if (toast.isError === true) return DANGER_STYLE;
  if (toast.isWarning === true) return WARNING_STYLE;
  return TOAST_STYLES[(toast.type || '').toLowerCase()] || WARNING_STYLE;
}

/**
 * Determina si un toast representa un fallo crítico que requiere anuncio inmediato.
 * @param {ToastItem} toast
 * @returns {boolean}
 */
function isCriticalToast(toast) {
  if (toast.isError === true) return true;
  const type = (toast.type || '').toLowerCase();
  return type === 'api_error' || type === 'error' || type === 'danger';
}

/**
 * @param {Object} props
 * @param {ToastItem} props.toast
 * @param {AppDispatch} props.dispatch
 */
function ToastItemView({ toast, dispatch }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      dispatch({ type: 'REMOVE_TOAST', id: toast.id });
    }, TOAST_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [toast.id, dispatch]);

  const style = getToastStyle(toast);
  const message = toast.data?.message || getEventDetails(toast.type).toastText(toast.data || {});
  const isCritical = isCriticalToast(toast);
  const role = isCritical ? 'alert' : 'status';
  const ariaLive = isCritical ? 'assertive' : 'polite';

  return html`
    <div
      class="toast-card toast-${style.tone}"
      role=${role}
      aria-live=${ariaLive}
      aria-atomic="true"
    >
      <i class="fa-solid ${style.icon} toast-icon" aria-hidden="true"></i>
      <p class="toast-text"><span class="sr-only">${style.label}: </span>${message}</p>
      <button
        type="button"
        class="toast-close"
        data-tooltip="Cerrar"
        aria-label="Cerrar notificación"
        onClick=${() => dispatch({ type: 'REMOVE_TOAST', id: toast.id })}
      >
        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
      </button>
    </div>
  `;
}

/**
 * Superposición de notificaciones toast respetando prioridad de lector de pantalla.
 *
 * @param {Object} props
 * @param {ToastItem[]} props.toasts
 * @param {AppDispatch} props.dispatch
 * @param {string} props.activeTab
 */
export function ToastOverlay({ toasts, dispatch, activeTab }) {
  // Descartar inmediatamente toasts de seguidores si se generan estando en la pestaña 'users'
  useEffect(() => {
    if (activeTab !== 'users' || !toasts || toasts.length === 0) return;
    toasts.forEach(toast => {
      if (!toast) return;
      const type = (toast.type || '').toLowerCase();
      if (type === 'follower_new' || type === 'follower_lost' || type === 'twitch_follow') {
        dispatch({ type: 'REMOVE_TOAST', id: toast.id });
      }
    });
  }, [activeTab, toasts, dispatch]);

  if (!toasts || toasts.length === 0) return null;

  const visibleToasts = toasts.filter(toast => {
    if (!toast) return false;
    const type = (toast.type || '').toLowerCase();

    // Notificaciones de seguidores solo cuando NO se está en la pestaña de usuarios
    if (type === 'follower_new' || type === 'follower_lost' || type === 'twitch_follow') {
      return activeTab !== 'users';
    }

    return (
      type === 'api_error' ||
      type === 'error' ||
      type === 'warning' ||
      type === 'danger' ||
      type === 'api_success' ||
      type === 'success' ||
      type === 'mod_action' ||
      toast.isError === true ||
      toast.isWarning === true
    );
  });

  if (visibleToasts.length === 0) return null;

  // De a una, para no salir de la cabecera; las demás esperan y los fallos van primero
  const current = visibleToasts.find(isCriticalToast) || visibleToasts[0];

  return html`
    <div class="toast-overlay" role="region" aria-label="Notificaciones del sistema">
      <${ToastItemView} key=${current.id} toast=${current} dispatch=${dispatch} />
    </div>
  `;
}
