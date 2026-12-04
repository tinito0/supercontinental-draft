// Pure rules of the league site's local copy of match_lines / live_matches (utils/matchLinesCache.js).
import { applyLinesDocs, emptyLinesCache, LINES_FULL_REFRESH_MS, linesList, linesNeedFullLoad, linesSyncSince, LINES_SYNC_OVERLAP_MS } from '../utils/matchLinesCache.js';

const doc = (id, startedAt, updatedAtMs, extra = {}) => ({ id, data: { matchKey: id, startedAt, ...extra }, updatedAtMs });

describe('match lines cache', () => {
  it('reads everything when there is no copy, it is old or from another format', () => {
    const now = 100 * LINES_FULL_REFRESH_MS;
    expect(linesNeedFullLoad(undefined, now)).toBe(true);
    expect(linesNeedFullLoad(emptyLinesCache(now - LINES_FULL_REFRESH_MS - 1), now)).toBe(true);
    expect(linesNeedFullLoad({ ...emptyLinesCache(now), version: 99 }, now)).toBe(true);
    expect(linesNeedFullLoad(emptyLinesCache(now - 1), now)).toBe(false);
  });

  it('merges by id, follows the newest updatedAt and lists newest matches first', () => {
    let cache = applyLinesDocs(emptyLinesCache(), [doc('a', '20261101', 1000), doc('b', '20261120', 3000)]);
    cache = applyLinesDocs(cache, [doc('a', '20261101', 5000, { home: { possession: 55 } })]);
    expect(cache.syncedAt).toBe(5000);
    expect(cache.docs.a.home.possession).toBe(55);
    expect(linesList(cache, 10).map(d => d.matchKey)).toEqual(['b', 'a']);
    expect(linesList(cache, 1).map(d => d.matchKey)).toEqual(['b']);
    expect(linesSyncSince(cache)).toBe(Math.max(0, 5000 - LINES_SYNC_OVERLAP_MS));
  });
});
