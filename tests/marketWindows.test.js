// Pure: the scheduled market windows (supabase/functions/_shared/marketTime.js) and their admin form.
import { marketStateAt, marketWindows, nextMarketChange } from '../supabase/functions/_shared/marketTime.js';
import { isMarketOpen } from '../supabase/functions/_shared/market.js';
import { formToWindows, validateWindows } from '../utils/marketWindowsForm.js';

// The league's December: franchise 20/12 16:00 → 21/12 18:00, general 23/12 00:00 → 31/12 23:59 (Argentina, UTC-3).
const config = {
  status: 'scheduled',
  windows: [
    { mode: 'open', start: '2026-12-23T03:00:00.000Z', end: '2027-01-01T02:59:00.000Z' },
    { mode: 'FranchiseMarket', start: '2026-12-20T19:00:00.000Z', end: '2026-12-21T21:00:00.000Z' },
  ],
};
const at = iso => new Date(iso);

describe('marketStateAt', () => {
  it('is closed before the first window, with it as next', () => {
    const state = marketStateAt(config, at('2026-12-03T12:00:00Z'));
    expect(state.status).toBe('closed');
    expect(state.next.mode).toBe('FranchiseMarket');
    expect(state.upcoming.map(w => w.mode)).toEqual(['FranchiseMarket', 'open']);
    expect(nextMarketChange(state).toISOString()).toBe('2026-12-20T19:00:00.000Z');
  });

  it('is the franchise market inside its window, closing at its end', () => {
    const state = marketStateAt(config, at('2026-12-21T12:00:00Z'));
    expect(state.status).toBe('FranchiseMarket');
    expect(nextMarketChange(state).toISOString()).toBe('2026-12-21T21:00:00.000Z');
  });

  it('closes between windows and opens the general one on its date', () => {
    expect(marketStateAt(config, at('2026-12-22T12:00:00Z')).status).toBe('closed');
    expect(marketStateAt(config, at('2026-12-21T21:00:00Z')).status).toBe('closed');
    expect(marketStateAt(config, at('2026-12-23T03:00:00Z')).status).toBe('open');
    expect(marketStateAt(config, at('2027-01-02T00:00:00Z'))).toEqual({ status: 'closed', closesAt: null, next: null, upcoming: [] });
  });

  it('reads the old single openTime as a general market with no end', () => {
    const old = { status: 'scheduled', openTime: '2026-10-20T20:00' };
    expect(marketWindows(old)).toEqual([{ mode: 'open', start: at('2026-10-20T23:00:00Z'), end: null }]);
    expect(marketStateAt(old, at('2027-05-01T00:00:00Z')).status).toBe('open');
  });

  it('leaves manual states alone', () => {
    expect(marketStateAt({ status: 'FranchiseMarket' }).status).toBe('FranchiseMarket');
    expect(marketStateAt({ status: 'closed', windows: config.windows }).status).toBe('closed');
    expect(marketStateAt({ status: 'loading' }).status).toBe('loading');
  });
});

describe('isMarketOpen with windows (the market function)', () => {
  it('follows the windows; admins and early access always pass', () => {
    expect(isMarketOpen(config, {}, false, at('2026-12-20T20:00:00Z'))).toBe(true);
    expect(isMarketOpen(config, {}, false, at('2026-12-22T00:00:00Z'))).toBe(false);
    expect(isMarketOpen(config, { inWhitelist: true }, false, at('2026-12-22T00:00:00Z'))).toBe(true);
    expect(isMarketOpen(config, {}, true, at('2026-12-22T00:00:00Z'))).toBe(true);
  });
});

describe('admin form', () => {
  const row = (mode, start, end = '') => ({ key: start, mode, start, end });

  it('accepts the December calendar and stores it sorted', () => {
    const rows = [row('open', '2026-12-23T00:00', '2026-12-31T23:59'), row('FranchiseMarket', '2026-12-20T16:00', '2026-12-21T18:00')];
    expect(validateWindows(rows)).toBe('');
    expect(formToWindows(rows).map(w => w.mode)).toEqual(['FranchiseMarket', 'open']);
  });

  it('rejects missing starts, ends before starts and overlaps', () => {
    expect(validateWindows([])).toMatch(/al menos/);
    expect(validateWindows([row('open', '')])).toMatch(/apertura/);
    expect(validateWindows([row('open', '2026-12-23T00:00', '2026-12-22T00:00')])).toMatch(/después/);
    expect(validateWindows([row('FranchiseMarket', '2026-12-20T16:00'), row('open', '2026-12-23T00:00')])).toMatch(/pisan/);
    expect(validateWindows([row('FranchiseMarket', '2026-12-20T16:00', '2026-12-24T00:00'), row('open', '2026-12-23T00:00')])).toMatch(/pisan/);
  });
});
