// Draft de jóvenes promesas (reglamento T3): who can be in the pool, and how its picks show up in locks.
// Shared by the market Edge Function (market.js), the budget (budget.js) and the app.

export const YOUTH_DRAFT_MIN_AGE = 17;
export const YOUTH_DRAFT_MAX_AGE = 21;
export const YOUTH_DRAFT_MIN_OVR = 50;
export const YOUTH_DRAFT_MAX_OVR = 99;
// The administration takes each prospect to at least 83 in the PES editor before the draft.
export const YOUTH_DRAFT_EDITED_MIN_OVR = 83;
export const YOUTH_DRAFT_EDITED_MAX_OVR = 99;
export const YOUTH_DRAFT_MAX_POOL = 40;

export const YOUTH_DRAFT_RULE_TEXT = `Edad ${YOUTH_DRAFT_MIN_AGE}-${YOUTH_DRAFT_MAX_AGE} y media original de ${YOUTH_DRAFT_MIN_OVR} o más`;

export const youthDraftPath = appId => `artifacts/${appId}/public/data/config/youthDraft`;
// The published pool (edited sheets) lives apart from the public document: firestore.rules let only the club on the
// clock, the admins and the PES roles read it (OWASP audit, Dec 2026). The public document keeps order, turn, picks
// and `pickedPool`, the sheets of the prospects already chosen, so everyone sees those.
export const youthDraftPoolPath = appId => `artifacts/${appId}/public/data/config/youthDraftPool`;

/** The pool to use: the private document's, or a legacy one still inside the public document. */
export function poolOf(draft, poolDoc) {
  if (Array.isArray(poolDoc?.pool)) return poolDoc.pool;
  return Array.isArray(draft?.pool) ? draft.pool : [];
}

/**
 * Eligibility uses the catalog values (the unedited game data), never the edited rating.
 * @param {{ Age?: number, OVR_CALCULADO?: number } | null | undefined} player
 */
export function isYouthDraftEligible(player) {
  if (!player) return false;
  const age = Number(player.Age);
  const ovr = Number(player.OVR_CALCULADO);
  return age >= YOUTH_DRAFT_MIN_AGE && age <= YOUTH_DRAFT_MAX_AGE && ovr >= YOUTH_DRAFT_MIN_OVR && ovr <= YOUTH_DRAFT_MAX_OVR;
}

/** Ids of the published pool, as strings. Picked or not, they stay out of the regular market all season. */
export function youthDraftPoolIds(draft) {
  return new Set((Array.isArray(draft?.pool) ? draft.pool : []).map(entry => String(entry?.id)));
}

/** A lock written by a youth-draft pick: free, and neither releasable nor transferable. */
export const isYouthDraftLock = lock => lock?.isDraftee === true;
