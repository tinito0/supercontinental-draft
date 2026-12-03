// Administración → General → Programado: the market windows as the form edits them (datetime-local text in the
// admin's zone) and as config/market stores them (ISO instants, read by supabase/functions/_shared/marketTime.js).
// Pure, so it is tested without the form.
import { marketWindows } from '../supabase/functions/_shared/marketTime.js';
import { toLocalDateTimeInput } from './helpers.js';

let nextKey = 0;
const key = () => `w${(nextKey += 1)}`;

/** A blank window for the form: a general market starting now, with no end. */
export function blankWindow(mode = 'open', now = new Date()) {
  return { key: key(), mode, start: toLocalDateTimeInput(now), end: '' };
}

/** config/market → rows for the form. */
export function windowsToForm(config) {
  return marketWindows(config).map(w => ({
    key: key(), mode: w.mode, start: toLocalDateTimeInput(w.start), end: w.end ? toLocalDateTimeInput(w.end) : '',
  }));
}

const instant = text => {
  const date = text ? new Date(text) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

/**
 * The first problem of the rows, or '' when they can be saved: each needs a start, an end (if any) after it, and two
 * windows can't overlap (a window with no end has to be the last one).
 */
export function validateWindows(rows) {
  if (!rows.length) return 'Agregá al menos una fecha.';
  const parsed = rows.map(row => ({ start: instant(row.start), end: row.end ? instant(row.end) : null, hasEnd: Boolean(row.end) }));
  if (parsed.some(w => !w.start)) return 'Cada mercado necesita fecha y hora de apertura.';
  if (parsed.some(w => w.hasEnd && !w.end)) return 'Revisá la fecha de cierre.';
  if (parsed.some(w => w.end && w.end <= w.start)) return 'El cierre tiene que ser después de la apertura.';
  const sorted = [...parsed].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    if (!prev.end || prev.end > sorted[i].start) return 'Dos mercados se pisan: uno tiene que cerrar antes de que abra el otro.';
  }
  return '';
}

/** Rows → what config/market stores, sorted by start. Call validateWindows first. */
export function formToWindows(rows) {
  return rows
    .map(row => ({ mode: row.mode, start: new Date(row.start).toISOString(), end: row.end ? new Date(row.end).toISOString() : null }))
    .sort((a, b) => a.start.localeCompare(b.start));
}
