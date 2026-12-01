// Concurrent editing of one workspace. Saved operations replay in server order; a draft remembers which saved
// operation it was made on top of, so saving can tell when someone else saved the same field in between.
// Pure: the caller passes the key function (components/pes/opKeys.js opKey) that says "what an operation changes".
import { PesError } from './core/errors.js';

/** Operations whose value replaces the previous one. Adds and removals of squad rows are not compared. */
export const isOverwrite = op => op.type.endsWith('.set') || op.type === 'bin.team.tactics';

/**
 * Saved operations in the order the server stored them: Firestore commit time (createdAtMs), then the position
 * inside the save (seq). seq alone came from each computer's clock, so a computer running late lost to older saves.
 */
export function orderSavedOps(ops) {
  return [...ops].sort((a, b) => (a.createdAtMs ?? Infinity) - (b.createdAtMs ?? Infinity) || (a.seq ?? 0) - (b.seq ?? 0));
}

/** key → the last active saved operation with that key (ops already in server order). */
export function lastSavedByKey(savedOps, keyOf) {
  const last = new Map();
  for (const op of savedOps) if (op.state !== 'discarded' && isOverwrite(op)) last.set(keyOf(op), op);
  return last;
}

/** The id of the saved operation a new draft is based on, or null when nobody saved that field yet. */
export function basedOnFor(op, savedOps, keyOf) {
  return lastSavedByKey(savedOps, keyOf).get(keyOf(op))?.id ?? null;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Drafts whose field someone saved after the draft was made, with a different value. One entry per key; `group`
 * is the edit the draft belongs to (a Player.bin change and its EDIT twin share it).
 * Drafts made before this check existed (no `basedOn`) are not compared.
 */
export function findConflicts(drafts, savedOps, keyOf) {
  const last = lastSavedByKey(savedOps, keyOf);
  const firstDraft = new Map();
  const lastDraft = new Map();
  for (const d of drafts) {
    if (!isOverwrite(d) || !('basedOn' in d)) continue;
    const key = keyOf(d);
    if (!firstDraft.has(key)) firstDraft.set(key, d);
    lastDraft.set(key, d);
  }
  const conflicts = [];
  for (const [key, first] of firstDraft) {
    const theirs = last.get(key);
    if (!theirs || theirs.id === first.basedOn) continue;
    const mine = lastDraft.get(key);
    if (same(theirs.value, mine.value)) continue;
    conflicts.push({ key, group: mine.group ?? mine.clientId, mine, theirs });
  }
  return conflicts;
}

export class PesConflictError extends PesError {
  constructor(conflicts) {
    super('SAVE_CONFLICT', `${conflicts.length === 1 ? 'Un campo que cambiaste lo guardó' : `${conflicts.length} campos que cambiaste los guardó`} otra persona mientras tanto. Elegí con qué valor quedarte.`, { conflicts });
    this.name = 'PesConflictError';
    this.conflicts = conflicts;
  }
}

/**
 * Applies the choices: «theirs» drops every draft of that edit (group), «mine» keeps it (saved later, it wins).
 * Throws PesConflictError while a conflict has no choice.
 * @param {Record<string, 'mine'|'theirs'>} choices by conflict key
 */
export function resolveConflicts(drafts, conflicts, choices = {}) {
  const open = conflicts.filter(c => !choices[c.key]);
  if (open.length) throw new PesConflictError(open);
  const dropGroups = new Set(conflicts.filter(c => choices[c.key] === 'theirs').map(c => c.group));
  return drafts.filter(d => !dropGroups.has(d.group ?? d.clientId));
}
