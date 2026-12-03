// Countdown and labels for the market's scheduled windows (MarketClosedBanner, MarketClosedScreen). Pure.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const pad = n => String(n).padStart(2, '0');

/**
 * "2 d 03:14:05" above a day, "03:14:05" below it, '' once the time has passed.
 * @param {number} msLeft milliseconds until the opening
 */
export function formatCountdown(msLeft) {
  if (!Number.isFinite(msLeft) || msLeft <= 0) return '';
  const days = Math.floor(msLeft / DAY);
  const hours = Math.floor((msLeft % DAY) / HOUR);
  const minutes = Math.floor((msLeft % HOUR) / MINUTE);
  const seconds = Math.floor((msLeft % MINUTE) / SECOND);
  const clock = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return days > 0 ? `${days} d ${clock}` : clock;
}

/** Short time left for an offer's turn: "31 h", "45 min", "menos de 1 min". */
export function formatTimeLeft(msLeft) {
  if (!Number.isFinite(msLeft) || msLeft <= 0) return '';
  if (msLeft >= HOUR) return `${Math.floor(msLeft / HOUR)} h`;
  if (msLeft >= MINUTE) return `${Math.floor(msLeft / MINUTE)} min`;
  return 'menos de 1 min';
}

/** How each market window is named on screen (supabase/functions/_shared/marketTime.js MARKET_WINDOW_MODES). */
export const MARKET_MODE_LABELS = { open: 'Mercado general', FranchiseMarket: 'Mercado de franquicia' };

/** "dom 20 dic, 16:00": short, for the calendar rows. */
export function formatMarketDateShort(date) {
  return date ? date.toLocaleString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/\./g, '') : '';
}

/** "sábado 20 de diciembre, 16:00" in the reader's zone. */
export function formatMarketDate(date) {
  return date ? date.toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
}
