// Firestore persistence for the PES workspace. Every write here is re-checked by
// firestore.rules (roles + field-level kit permissions), so a client that skips the UI
// still cannot persist an unauthorized operation.
import {
  collection, doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc, addDoc, onSnapshot,
  query, orderBy, where, writeBatch, serverTimestamp, Timestamp,
} from 'firebase/firestore';
import { applyOpDocs, emptyOpsCache, needsFullLoad, syncSince } from '../pes/opsCache.js';
import { clearOpsCache, getOpsCache, putOpsCache } from '../pes/storage/localStore.js';
import { orderSavedOps } from '../pes/conflicts.js';
import { db } from '../config/firebase.js';
import { APP_ID } from '../utils/constants.js';
import { manifestKey } from '../pes/kits/kitAssetResolver.js';

const base = `artifacts/${APP_ID}`;
const rolesCol = () => collection(db, `${base}/pes_roles`);
const wsCol = () => collection(db, `${base}/pes_workspaces`);
const wsDoc = id => doc(db, `${base}/pes_workspaces`, id);
const opsCol = id => collection(db, `${base}/pes_workspaces/${id}/ops`);
const exportsCol = id => collection(db, `${base}/pes_workspaces/${id}/exports`);
const kitTexturesDoc = (id, teamId) => doc(db, `${base}/pes_workspaces/${id}/kit_textures`, String(teamId));

/** Firestore rejects `undefined`; drop such keys recursively. */
function clean(v) {
  if (Array.isArray(v)) return v.map(clean);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, clean(x)]));
  }
  return v;
}

// ── Roles ────────────────────────────────────────────────
/** The PES role of a user. Existing app admins are always Super Admin. */
export async function fetchPesRole(uid, isAppAdmin) {
  if (isAppAdmin) return { role: 'super_admin', label: 'Super Admin' };
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, `${base}/pes_roles`, uid));
    return snap.exists() ? snap.data() : null;
  } catch {
    return null; // rules deny reading other users' roles; no role = no access
  }
}

export async function listPesRoles() {
  const snap = await getDocs(rolesCol());
  return snap.docs.map(d => ({ uid: d.id, ...d.data() }));
}

export function setPesRole(uid, { role, label = '', displayName = '' }, actorUid) {
  return setDoc(doc(db, `${base}/pes_roles`, uid), clean({ role, label, displayName, updatedBy: actorUid, updatedAt: serverTimestamp() }));
}

export function removePesRole(uid) {
  return deleteDoc(doc(db, `${base}/pes_roles`, uid));
}

// ── Workspaces ───────────────────────────────────────────
export async function listWorkspaces() {
  const snap = await getDocs(query(wsCol(), orderBy('createdAt', 'desc')));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function createWorkspace({ name, sources, leagueTeamIds = [] }, actorUid) {
  const ref = await addDoc(wsCol(), clean({ name, sources, leagueTeamIds, createdBy: actorUid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  return ref.id;
}

export function updateWorkspace(id, patch) {
  return updateDoc(wsDoc(id), clean({ ...patch, updatedAt: serverTimestamp() }));
}

/**
 * Deletes a workspace with its history, exports and validation (Super Admin). Subcollections first,
 * the workspace document last, so a failure halfway leaves it visible to retry.
 */
export async function deleteWorkspace(id) {
  for (const sub of ['ops', 'exports', 'meta', 'kit_textures']) {
    const snap = await getDocs(collection(db, `${base}/pes_workspaces/${id}/${sub}`));
    for (let i = 0; i < snap.docs.length; i += 450) {
      const batch = writeBatch(db);
      snap.docs.slice(i, i + 450).forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await deleteDoc(wsDoc(id));
  await clearOpsCache(id).catch(() => {});
}

export function subscribeWorkspace(id, cb, onError) {
  return onSnapshot(wsDoc(id), s => cb(s.exists() ? { id: s.id, ...s.data() } : null), onError);
}

// ── Operations (modification history) ────────────────────
/** Firestore rejects nested arrays (e.g. formation positions), so payloads travel as JSON text. */
const toJson = v => (v === undefined ? undefined : JSON.stringify(v));
const fromJson = (json, fallback) => (typeof json === 'string' ? JSON.parse(json) : fallback);

/** A stored op (plain values, times in ms, as the local cache keeps it) → the op the engine replays. */
function decodeOp(id, d) {
  const { valueJson, beforeJson, afterJson, ...rest } = d;
  return { id, ...rest, value: fromJson(valueJson, d.value), before: fromJson(beforeJson, d.before), after: fromJson(afterJson, d.after) };
}

/** A Firestore op document → plain values for the local cache (IndexedDB can't keep Timestamps as such). */
function plainOp(snap) {
  // A save still on its way has no server time yet: 'estimate' gives it the local one until the server answers.
  const { createdAt, discardedAt, ...data } = snap.data({ serverTimestamps: 'estimate' });
  return {
    id: snap.id,
    pending: snap.metadata.hasPendingWrites,
    data: { ...data, createdAtMs: createdAt?.toMillis?.(), ...(discardedAt ? { discardedAtMs: discardedAt.toMillis?.() } : {}) },
  };
}

/**
 * Saved operations in server order (commit time, then position in the save): see orderSavedOps. Reads the whole
 * history only the first time (or every two weeks, pes/opsCache.js); afterwards the ones kept in this browser are
 * shown at once and Firestore sends only ops created or discarded since the last visit.
 */
export function subscribeOps(id, cb, onError) {
  let cache = null;
  let stopped = false;
  let saveTimer = null;
  const unsubs = [];
  const emit = () => cb(orderSavedOps(Object.entries(cache.ops).map(([opId, d]) => decodeOp(opId, d))));
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => putOpsCache(id, cache).catch(() => {}), 1000);
  };
  const take = snap => {
    if (stopped) return;
    cache = applyOpDocs(cache, snap.docChanges().filter(c => c.type !== 'removed').map(c => plainOp(c.doc)));
    emit();
    persist();
  };

  (async () => {
    const stored = await getOpsCache(id).catch(() => null);
    if (stopped) return;
    if (needsFullLoad(stored)) {
      const snap = await getDocs(query(opsCol(id), orderBy('seq')));
      if (stopped) return;
      cache = applyOpDocs(emptyOpsCache(), snap.docs.map(plainOp));
      putOpsCache(id, cache).catch(() => {});
    } else {
      cache = stored;
    }
    emit();
    const since = Timestamp.fromMillis(syncSince(cache));
    unsubs.push(onSnapshot(query(opsCol(id), where('createdAt', '>', since)), take, onError));
    unsubs.push(onSnapshot(query(opsCol(id), where('discardedAt', '>', since)), take, onError));
  })().catch(error => { if (!stopped) onError?.(error); });

  return () => {
    stopped = true;
    unsubs.forEach(stop => stop());
    if (cache) { clearTimeout(saveTimer); putOpsCache(id, cache).catch(() => {}); }
  };
}

/**
 * Persists applied operations in order. Batches of ≤ 450 writes. A draft's clientId is its document id, so
 * retrying after a save that stopped half way can never store an operation twice (the rules reject
 * rewriting a saved op).
 */
export async function saveOps(id, ops, actor) {
  const now = Date.now();
  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(db);
    ops.slice(i, i + 450).forEach((op, k) => {
      batch.set(op.clientId ? doc(opsCol(id), op.clientId) : doc(opsCol(id)), clean({
        type: op.type, target: op.target, field: op.field, key: op.key, slot: op.slot, ext: op.ext, asset: op.asset,
        valueJson: toJson(op.value), beforeJson: toJson(op.before), afterJson: toJson(op.after), batch: op.batch, clientId: op.clientId,
        actorUid: actor.uid, actorRole: actor.role, actorLabel: actor.label, state: 'saved',
        seq: now + i + k, createdAt: serverTimestamp(),
      }));
    });
    await batch.commit();
  }
}

export function discardOp(id, opId, actorUid) {
  return updateDoc(doc(opsCol(id), opId), { state: 'discarded', discardedBy: actorUid, discardedAt: serverTimestamp() });
}

// ── Exports & validation ─────────────────────────────────
export function recordExport(id, manifest, actorUid) {
  return addDoc(exportsCol(id), clean({
    exportedBy: actorUid,
    exportedAt: serverTimestamp(),
    files: manifest.files,
    operations: manifest.operations,
    validation: manifest.validation,
    warnings: manifest.warnings.slice(0, 50),
    gameTested: false,
  }));
}

export async function listExports(id) {
  const snap = await getDocs(query(exportsCol(id), orderBy('exportedAt', 'desc')));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export function saveValidation(id, v, actorUid) {
  return setDoc(doc(db, `${base}/pes_workspaces/${id}/meta`, 'validation'), clean({
    passed: v.passed, errors: v.errors.length, warnings: v.warnings.length, preexisting: v.preexisting.length,
    checkedAt: v.checkedAt, checkedBy: actorUid,
  }));
}

// ── Shared kit-server textures ───────────────────────────
// pes_workspaces/{id}/kit_textures/{teamId}: which original kit-server files of a team are in Supabase Storage.
// `files` maps an encoded kit-server relative path (lower case) to { path, sha256, ext, size }; the bytes live
// at <workspaceId>/<sha256>.ftex (content-addressed, verified on download). Entries are only ever added.

export function subscribeKitTextures(id, teamId, cb, onError) {
  return onSnapshot(kitTexturesDoc(id, teamId), s => cb(s.exists() ? (s.data().files || {}) : {}), onError);
}

/**
 * Adds shared files to a team's manifest. `merge: true` deep-merges the `files` map, which is what is wanted
 * here: existing entries stay, new ones are added (entries are immutable, a different file is a different key).
 * @param {{ path: string, sha256: string, ext: string, size: number }[]} entries
 */
export function addKitTextures(id, teamId, entries, actorUid) {
  const files = Object.fromEntries(entries.map(e => [manifestKey(e.path), { path: e.path, sha256: e.sha256, ext: e.ext, size: e.size }]));
  return setDoc(kitTexturesDoc(id, teamId), { teamId: Number(teamId), files, updatedBy: actorUid, updatedAt: serverTimestamp() }, { merge: true });
}
