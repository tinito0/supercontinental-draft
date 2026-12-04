// Local copy of match_lines and live_matches for the league site (hooks/useLeagueData.js). Every visit used to read
// the whole season, one document per match, from every page with stats or matches (/estadisticas, /partidos, a player):
// on the Spark plan those reads ran out the daily quota (Dec 2026). Now each browser keeps the documents and asks
// Firestore only for those with `updatedAt` after its last read (match-feed sets it on both; the possession backfill too).
// A full read every few days catches anything else (a deleted match). Pure: IndexedDB and Firestore live in the
// hook.

export const LINES_CACHE_VERSION = 1;
export const LINES_FULL_REFRESH_MS = 3 * 24 * 60 * 60 * 1000;
export const LINES_SYNC_OVERLAP_MS = 2 * 60 * 1000;

export function emptyLinesCache(now = Date.now()) {
  return { version: LINES_CACHE_VERSION, fullAt: now, syncedAt: 0, docs: {} };
}

export function linesNeedFullLoad(cache, now = Date.now()) {
  return !cache || cache.version !== LINES_CACHE_VERSION || typeof cache.docs !== 'object' || !cache.fullAt
    || now - cache.fullAt > LINES_FULL_REFRESH_MS;
}

export function linesSyncSince(cache) {
  return Math.max(0, (cache?.syncedAt || 0) - LINES_SYNC_OVERLAP_MS);
}

/** Merges read documents ({ id, data, updatedAtMs }) by id; syncedAt follows the newest server time seen. */
export function applyLinesDocs(cache, docs) {
  const next = { ...cache.docs };
  let syncedAt = cache.syncedAt || 0;
  for (const { id, data, updatedAtMs } of docs) {
    next[id] = data;
    if (updatedAtMs) syncedAt = Math.max(syncedAt, updatedAtMs);
  }
  return { ...cache, docs: next, syncedAt };
}

/** The documents as the stats expect them: newest match first, at most `max`. */
export function linesList(cache, max) {
  return Object.values(cache?.docs || {})
    .sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))
    .slice(0, max);
}
