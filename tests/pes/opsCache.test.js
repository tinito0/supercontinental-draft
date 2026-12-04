// Pure merge rules of the local ops cache (pes/opsCache.js); Firestore and IndexedDB are not involved.
import { applyOpDocs, emptyOpsCache, FULL_REFRESH_MS, needsFullLoad, SYNC_OVERLAP_MS, syncSince } from '../../pes/opsCache.js';

const op = (id, createdAtMs, extra = {}) => ({ id, data: { type: 'bin.player', state: 'saved', createdAtMs, ...extra }, pending: false });

describe('ops cache', () => {
  it('reads everything the first time, when stale and after a format change', () => {
    const now = 10 * FULL_REFRESH_MS;
    expect(needsFullLoad(null, now)).toBe(true);
    expect(needsFullLoad({ ...emptyOpsCache(now - FULL_REFRESH_MS - 1) }, now)).toBe(true);
    expect(needsFullLoad({ ...emptyOpsCache(now), version: 0 }, now)).toBe(true);
    expect(needsFullLoad(emptyOpsCache(now - 1000), now)).toBe(false);
  });

  it('keeps the newest server time and starts the next read a little before it', () => {
    const cache = applyOpDocs(emptyOpsCache(), [op('a', 1000), op('b', 5000)]);
    expect(Object.keys(cache.ops)).toEqual(['a', 'b']);
    expect(cache.syncedAt).toBe(5000);
    expect(syncSince({ syncedAt: 10 * SYNC_OVERLAP_MS })).toBe(9 * SYNC_OVERLAP_MS);
    expect(syncSince({ syncedAt: 1 })).toBe(0);
  });

  it('a pending save is shown but does not move the sync point', () => {
    const cache = applyOpDocs(emptyOpsCache(), [op('a', 1000), { ...op('local', 9000), pending: true }]);
    expect(cache.ops.local).toBeDefined();
    expect(cache.syncedAt).toBe(1000);
  });

  it('a discard replaces the op and counts its own time; seeing a doc twice changes nothing', () => {
    let cache = applyOpDocs(emptyOpsCache(), [op('a', 1000)]);
    cache = applyOpDocs(cache, [op('a', 1000, { state: 'discarded', discardedAtMs: 7000 })]);
    cache = applyOpDocs(cache, [op('a', 1000, { state: 'discarded', discardedAtMs: 7000 })]);
    expect(cache.ops.a.state).toBe('discarded');
    expect(Object.keys(cache.ops)).toHaveLength(1);
    expect(cache.syncedAt).toBe(7000);
  });
});
