// When a scheduled market opens. Shared by the market function (UTC runtime) and the app (manager's
// browser), so both compare against the same instant. Pure.

/** The league plays on Argentine time (no daylight saving). Used only for values saved without a zone. */
export const LEAGUE_UTC_OFFSET = '-03:00';

const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * config/market.openTime → Date, or null when missing or invalid.
 * New values are ISO instants (GeneralAdminSection saves toISOString()). Older ones were the admin's
 * datetime-local text ('YYYY-MM-DDTHH:mm', no zone): they are read as league time, not as the reader's
 * own zone, which on the server is UTC (it opened 3 h early).
 */
export function parseOpenTime(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.trim();
  const date = new Date(HAS_ZONE.test(text) ? text : `${text.length === 16 ? `${text}:00` : text}${LEAGUE_UTC_OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

// ── Market windows ──────────────────────────────────────────────────────────────────────────────────────────────
// config/market with status 'scheduled' carries `windows`: [{ mode: 'open'|'FranchiseMarket', start, end }], ISO
// instants written by Administración → General; `end` null means it stays open. Between windows the market is
// closed. Older documents had a single `openTime` (a general market with no end): read as one window.

export const MARKET_WINDOW_MODES = ['open', 'FranchiseMarket'];

/** The valid windows of a scheduled market, sorted by start. Invalid ones (no start, end before start) are dropped. */
export function marketWindows(config) {
  if (config?.status !== 'scheduled') return [];
  const raw = Array.isArray(config.windows) && config.windows.length
    ? config.windows
    : config.openTime ? [{ mode: 'open', start: config.openTime, end: null }] : [];
  return raw
    .map(w => ({ mode: MARKET_WINDOW_MODES.includes(w?.mode) ? w.mode : 'open', start: parseOpenTime(w?.start), end: parseOpenTime(w?.end) }))
    .filter(w => w.start && (!w.end || w.end > w.start))
    .sort((a, b) => a.start - b.start);
}

/**
 * The market as it is at `now`: 'open', 'FranchiseMarket' or 'closed' ('loading' passes through), when the current
 * window closes and which one comes next. Shared by the market function and the app, so both switch at the same
 * instant.
 * `upcoming` lists every window still to open, for the closed screen's calendar.
 * @returns {{ status: string, closesAt: Date|null, next: { mode: string, start: Date, end: Date|null }|null,
 *   upcoming: { mode: string, start: Date, end: Date|null }[] }}
 */
export function marketStateAt(config, now = new Date()) {
  const status = config?.status || 'closed';
  if (status === 'open' || status === 'FranchiseMarket') return { status, closesAt: null, next: null, upcoming: [] };
  if (status !== 'scheduled') return { status: status === 'loading' ? 'loading' : 'closed', closesAt: null, next: null, upcoming: [] };
  const t = now.getTime();
  const windows = marketWindows(config);
  const active = windows.find(w => w.start.getTime() <= t && (!w.end || t < w.end.getTime()));
  const upcoming = windows.filter(w => w.start.getTime() > t);
  const next = upcoming[0] || null;
  return active ? { status: active.mode, closesAt: active.end, next, upcoming } : { status: 'closed', closesAt: null, next, upcoming };
}

/** The next instant the state changes (a window opens or closes), or null. */
export function nextMarketChange(state) {
  const times = [state?.closesAt, state?.next?.start].filter(Boolean).map(d => d.getTime());
  return times.length ? new Date(Math.min(...times)) : null;
}
