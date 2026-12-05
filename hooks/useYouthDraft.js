import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase.js';
import { APP_ID } from '../utils/constants.js';
import { youthDraftPath, youthDraftPoolPath, youthDraftTestPath } from '../utils/youthDraft.js';

/**
 * Live youth-draft document (utils/youthDraft.js). `draft` is undefined while loading and null when there is none.
 * The real draft's pool sheets come from config/youthDraftPool, which only the club on the clock, admins and PES
 * roles may read: for everyone else `draft.pool` holds just the prospects already picked (`pickedPool`).
 * @param {boolean} [enabled=true]
 * @param {{ test?: boolean }} [options] test: the admins' rehearsal (config/youthDraftTest), pool included
 */
export function useYouthDraft(enabled = true, { test = false } = {}) {
  const [draft, setDraft] = useState(undefined);
  const [privatePool, setPrivatePool] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!enabled || !db) return undefined;
    return onSnapshot(
      doc(db, test ? youthDraftTestPath(APP_ID) : youthDraftPath(APP_ID)),
      (snap) => { setDraft(snap.exists() ? snap.data() : null); setError(null); },
      (err) => { console.error('Draft de promesas:', err); setError(err); setDraft(null); },
    );
  }, [enabled, test]);

  // Tried again whenever the turn or the publication changes: the rules say whether this account may read it now.
  const turnTeamId = draft?.turnTeamId ?? null;
  const publishedAt = draft?.publishedAt ?? null;
  useEffect(() => {
    if (!enabled || !db || test || !publishedAt) { setPrivatePool(null); return undefined; }
    return onSnapshot(
      doc(db, youthDraftPoolPath(APP_ID)),
      (snap) => setPrivatePool(snap.exists() && Array.isArray(snap.data().pool) ? snap.data().pool : null),
      () => setPrivatePool(null),
    );
  }, [enabled, test, turnTeamId, publishedAt]);

  const merged = useMemo(() => {
    if (!draft) return draft;
    if (test) return draft;
    const legacy = Array.isArray(draft.pool) && draft.pool.length ? draft.pool : null;
    const pool = privatePool ?? legacy ?? (Array.isArray(draft.pickedPool) ? draft.pickedPool : []);
    return { ...draft, pool };
  }, [draft, privatePool, test]);

  return { draft: merged, error };
}
