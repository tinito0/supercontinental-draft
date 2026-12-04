// One public document with every player lock (public/data/locks_index/current), so a manager opening the draft reads
// 1 document instead of the ~400 of player_locks: on Firestore's Spark plan every read counts (the quota ran out in
// Dec 2026). player_locks stays the ownership record; this is a copy.
//
// - The market function updates the copy in the same transaction as each lock it writes, with a masked write
//   (locks.`id` only) and no read of the copy: concurrent signings don't contend on it.
// - The admin's browser compares the copy with player_locks and rewrites it whole when they differ (hooks/
//   useFirebaseData.js): that builds it the first time and repairs anything changed by hand (season reset, team
//   deletion). Only a copy it wrote carries `complete: true`.
// - Without `complete`, managers read player_locks as before.
// Shared by the function and the app; no imports from outside supabase/functions.

export const LOCKS_INDEX_DOC = 'locks_index/current';

/** The fields of a lock that the draft reads, normalised so two copies compare equal. */
export function indexEntry(lock) {
  return {
    lockedBy: lock?.lockedBy ?? null,
    teamName: lock?.teamName ?? '',
    lockedAt: lock?.lockedAt ?? null,
    isFranchise: lock?.isFranchise === true,
    isDraftee: lock?.isDraftee === true,
  };
}

/** player_locks (id → lock) as the copy stores it. */
export function indexLocks(locks) {
  return Object.fromEntries(Object.entries(locks || {}).map(([id, lock]) => [String(id), indexEntry(lock)]));
}

/** Whether the copy's `locks` map says the same as player_locks. */
export function sameLocks(indexed, locks) {
  const a = indexed || {};
  const b = indexLocks(locks);
  const keys = Object.keys(b);
  if (Object.keys(a).length !== keys.length) return false;
  return keys.every(id => {
    const x = a[id];
    const y = b[id];
    return x && x.lockedBy === y.lockedBy && (x.teamName ?? '') === y.teamName && (x.lockedAt ?? null) === y.lockedAt
      && x.isFranchise === y.isFranchise && x.isDraftee === y.isDraftee;
  });
}

/** Firestore field path of one lock in the copy (ids are digits, so the segment is quoted). */
export function lockFieldPath(id) {
  return `locks.\`${String(id).replace(/[`\\]/g, '\\$&')}\``;
}

/**
 * Adds to a REST transaction (firestoreRest.js) the copy's update for some locks: { [playerId]: lock | null },
 * null for a deleted lock. A masked set: only those entries change, the document is created if missing (then
 * without `complete`, so managers keep reading player_locks until the admin's browser completes it).
 */
export function writeLocksIndex(tx, indexPath, changes) {
  const entries = Object.entries(changes || {});
  if (!entries.length) return;
  const locks = {};
  for (const [id, lock] of entries) if (lock) locks[String(id)] = indexEntry(lock);
  tx.set(indexPath, { locks }, { mask: entries.map(([id]) => lockFieldPath(id)), serverTimestamps: ['updatedAt'] });
}
