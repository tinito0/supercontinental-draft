// Local copy of a workspace's saved operations (pes_workspaces/{id}/ops), so opening the editor reads only what
// changed since the last visit instead of the whole history: on the Spark plan every document read counts, and a
// history of thousands of ops read on each open spent the daily quota (Dec 2026).
//
// Ops only change in two ways (services/pesWorkspaceService.js, firestore.rules): created with a server
// `createdAt`, or discarded with a server `discardedAt`. So two queries "createdAt > t" and "discardedAt > t" catch
// every change after t. t is the newest server time already seen, minus an overlap for commits that land slightly
// out of order; documents are merged by id, so seeing one twice is harmless. Pure: storage and Firestore live in the
// service.

export const OPS_CACHE_VERSION = 1;
/** A full read now and then, as a safety net for anything the incremental reads could miss. */
export const FULL_REFRESH_MS = 14 * 24 * 60 * 60 * 1000;
export const SYNC_OVERLAP_MS = 2 * 60 * 1000;

/** An empty cache, as after a full read starting at `now`. */
export function emptyOpsCache(now = Date.now()) {
  return { version: OPS_CACHE_VERSION, fullAt: now, syncedAt: 0, ops: {} };
}

/** Whether the stored cache can't be used and the whole history has to be read again. */
export function needsFullLoad(cache, now = Date.now()) {
  return !cache || cache.version !== OPS_CACHE_VERSION || typeof cache.ops !== 'object' || !cache.fullAt
    || now - cache.fullAt > FULL_REFRESH_MS;
}

/** Server time from which the incremental queries start. */
export function syncSince(cache) {
  return Math.max(0, (cache?.syncedAt || 0) - SYNC_OVERLAP_MS);
}

/**
 * Merges documents read from Firestore. Each entry: { id, data, pending } where data holds plain values (times as
 * createdAtMs / discardedAtMs). A write still pending has only an estimated time: it is shown but does not move
 * syncedAt, which only follows times the server assigned.
 */
export function applyOpDocs(cache, docs) {
  const ops = { ...cache.ops };
  let syncedAt = cache.syncedAt || 0;
  for (const { id, data, pending } of docs) {
    ops[id] = data;
    if (!pending) syncedAt = Math.max(syncedAt, data.createdAtMs || 0, data.discardedAtMs || 0);
  }
  return { ...cache, ops, syncedAt };
}
