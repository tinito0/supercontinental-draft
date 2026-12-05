// Admin writes of the youth-draft documents (utils/youthDraft.js describes them). firestore.rules let only the admin
// (or the PES Super Admin) write config/*. Real picks go through the market function (services/marketService.js);
// rehearsal picks (config/youthDraftTest) are written here, since they sign nobody.
import { deleteDoc, doc, runTransaction, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../config/firebase.js';
import { APP_ID } from '../utils/constants.js';
import { youthDraftPath, youthDraftPoolPath, youthDraftTestPath, rehearsalPick, rehearsalUndo } from '../utils/youthDraft.js';

const draftRef = (test = false) => doc(db, test ? youthDraftTestPath(APP_ID) : youthDraftPath(APP_ID));
// The pool's sheets: readable only by the club on the clock, admins and PES roles (firestore.rules).
const poolRef = () => doc(db, youthDraftPoolPath(APP_ID));

// mergeFields: each field is replaced whole. With merge: true a removed candidate or team would stay in the map.
const write = (data, test = false) => setDoc(draftRef(test), { ...data, updatedAt: serverTimestamp() }, { mergeFields: [...Object.keys(data), 'updatedAt'] });

/** Ids marked as prospects in the PES editor (not published yet). */
export const saveCandidates = (ids) => write({ candidates: [...new Set(ids.map(Number))] });

/**
 * Publishes the pool built from the PES working copy: the sheets to the private document, and to the public one
 * only their count (`pool` stays empty there). The market function reads the private one.
 */
export const publishPool = ({ pool, workspaceId }) => {
  const batch = writeBatch(db);
  batch.set(poolRef(), { pool, updatedAt: serverTimestamp() });
  const data = { pool: [], poolSize: pool.length, workspaceId: workspaceId || null, publishedAt: new Date().toISOString() };
  batch.set(draftRef(), { ...data, updatedAt: serverTimestamp() }, { mergeFields: [...Object.keys(data), 'updatedAt'] });
  return batch.commit();
};

/**
 * Takes the published pool off the market (they go back to regular signings); candidates and order stay.
 * Only before the first pick: the caller checks isPoolLocked.
 */
export const unpublishPool = () => {
  const batch = writeBatch(db);
  batch.set(poolRef(), { pool: [], updatedAt: serverTimestamp() });
  const data = { pool: [], poolSize: 0, turnTeamId: null, publishedAt: null };
  batch.set(draftRef(), { ...data, updatedAt: serverTimestamp() }, { mergeFields: [...Object.keys(data), 'updatedAt'] });
  return batch.commit();
};

/**
 * Starts a rehearsal with this pool and the real draft's order: clean picks, no turn open.
 */
export const startRehearsal = ({ pool, order }) => setDoc(draftRef(true), {
  pool, order: [...(order || [])], picks: {}, turnTeamId: null, publishedAt: new Date().toISOString(), updatedAt: serverTimestamp(),
});

/** Pick order, loaded by hand. */
export const saveOrder = (order, { test = false } = {}) => write({ order: [...order] }, test);

/** Opens the turn of one club (null closes it). */
export const setTurn = (teamId, { test = false } = {}) => write({ turnTeamId: teamId || null }, test);

/** Rehearsal: the club with the turn takes a prospect, and the turn closes, as in the real draft. */
export const pickRehearsal = ({ teamId, playerId }) => runTransaction(db, async (tx) => {
  const snap = await tx.get(draftRef(true));
  const picks = rehearsalPick(snap.exists() ? snap.data() : null, teamId, playerId);
  tx.set(draftRef(true), { picks, turnTeamId: null, updatedAt: serverTimestamp() }, { mergeFields: ['picks', 'turnTeamId', 'updatedAt'] });
});

/** Rehearsal: undoes a club's pick and gives it the turn again. */
export const undoRehearsalPick = ({ teamId }) => runTransaction(db, async (tx) => {
  const snap = await tx.get(draftRef(true));
  const picks = rehearsalUndo(snap.exists() ? snap.data() : null, teamId);
  tx.set(draftRef(true), { picks, turnTeamId: teamId, updatedAt: serverTimestamp() }, { mergeFields: ['picks', 'turnTeamId', 'updatedAt'] });
});

/** Deletes the whole draft: pool, order and picks. Picked players keep their locks until the season reset. */
export const deleteYouthDraft = async ({ test = false } = {}) => {
  await deleteDoc(draftRef(test));
  if (!test) await deleteDoc(poolRef());
};
