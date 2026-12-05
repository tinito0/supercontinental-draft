// Draft de jóvenes promesas on the client: the published pool shown with its edited sheets, the candidate checks of
// the PES editor and the turn order. The rules the server enforces live in supabase/functions/_shared/youthDraft.js.
//
// Document artifacts/{APP_ID}/public/data/config/youthDraft (written by the admin, read by everyone):
//   candidates  ids marked in the PES editor, not yet published
//   pool        [{ id, name, age, position, ovr, originalOvr, stats, traits }] published from the PES working copy
//   order       team ids in pick order, loaded by hand in Administración
//   turnTeamId  the team allowed to pick now (null between turns)
//   picks       { teamId: playerId }, written only by the market function
import { playerRating, RATING_FIELDS } from '../pes/rating.js';
import { PLAYER_EXTRA_FIELDS } from '../pes/formats/pes2021/playerExtraLayout.js';
import { PLAYING_STYLE_BY_ID, MAPEO_POS_ID } from './constants.js';
import { normalizarString } from './helpers.js';
import {
  isYouthDraftEligible, youthDraftPoolIds,
  YOUTH_DRAFT_EDITED_MIN_OVR, YOUTH_DRAFT_EDITED_MAX_OVR, YOUTH_DRAFT_MAX_POOL,
} from '../supabase/functions/_shared/youthDraft.js';

export {
  isYouthDraftEligible, youthDraftPoolIds, youthDraftPath, youthDraftPoolPath, poolOf, isYouthDraftLock,
  YOUTH_DRAFT_RULE_TEXT, YOUTH_DRAFT_EDITED_MIN_OVR, YOUTH_DRAFT_EDITED_MAX_OVR, YOUTH_DRAFT_MAX_POOL,
} from '../supabase/functions/_shared/youthDraft.js';

// Same groups as scripts/main.py RADAR_STATS_MAP, so an edited sheet gets the radar the catalog would give it.
const RADAR_STATS = {
  STAT_SHO: ['Finishing', 'PlaceKicking', 'Curl', 'KickingPower', 'Heading'],
  STAT_PAS: ['LowPass', 'LoftedPass', 'TightPossession'],
  STAT_STR: ['PhysicalContact', 'Jump', 'Stamina'],
  STAT_DEF: ['DefensiveAwareness', 'BallWinning', 'Aggression'],
  STAT_SPD: ['Speed', 'Acceleration'],
  STAT_DRI: ['BallControl', 'Dribbling', 'OffensiveAwareness', 'Balance'],
  STAT_GK: ['GKAwareness', 'GKCatching', 'GKClearing', 'GKReflexes', 'GKReach'],
};

const STAT_FIELDS = RATING_FIELDS.filter(field => field !== 'registeredPosition');

/** Player.bin field → catalog column (gkReach → GKReach, ballControl → BallControl). */
const catalogKey = field => (field.startsWith('gk') ? `GK${field.slice(2)}` : field[0].toUpperCase() + field.slice(1));

/** The OVR of the unedited game data. Pool players carry it apart once the edited sheet is laid over them. */
export const originalOvrOf = player => Number(player?.OVR_ORIGINAL ?? player?.OVR_CALCULADO) || 0;

/**
 * Whether a player can be marked as a prospect, with the reason when not. Uses the catalog (original) values.
 * @param {object | undefined} appPlayer catalog row
 */
export function candidateCheck(appPlayer) {
  if (!appPlayer) return { eligible: false, reason: 'No está en el mercado (jugadores.json).' };
  const original = { Age: appPlayer.Age, OVR_CALCULADO: originalOvrOf(appPlayer) };
  if (!isYouthDraftEligible(original)) {
    return { eligible: false, reason: `Tiene ${appPlayer.Age} años y media ${original.OVR_CALCULADO} en el juego original.` };
  }
  return { eligible: true, reason: '' };
}

/** Whether the edited rating is in the 83–99 range the reglamento asks for. */
export const isEditedOvrInRange = ovr => ovr >= YOUTH_DRAFT_EDITED_MIN_OVR && ovr <= YOUTH_DRAFT_EDITED_MAX_OVR;

/**
 * Rating of the sheet as it is now in the PES working copy, or null when a field is missing.
 * @param {(field: string) => number} get reads a Player.bin field of this player
 */
export function editedRating(get) {
  const player = Object.fromEntries(RATING_FIELDS.map(field => [field, get(field)]));
  if (RATING_FIELDS.some(field => !Number.isFinite(player[field]))) return null;
  try {
    return playerRating(player);
  } catch {
    return null;
  }
}

/**
 * Pool entry published from the PES working copy: the edited sheet, plus the original OVR for reference.
 * @param {{ id: number, get: (field: string) => any, appPlayer?: object, position: string }} input
 */
// Skills and COM styles of the sheet, under the catalog's keys (the CSV columns: ScissorsFeint, Trickster, …).
const TRAIT_FIELDS = PLAYER_EXTRA_FIELDS.filter(f => f.group === 'skill' || f.group === 'comStyle');
// Player.bin aptitude field → the catalog's AptitudeXX (scripts/main.py MAPEO_APTITUD_CSV_A_JSON), same 0/1/2 values.
const APTITUDE_KEYS = {
  posGK: 'PT', posCB: 'DFC', posLB: 'LI', posRB: 'LD', posDMF: 'MCD', posCMF: 'MC', posLMF: 'MI', posRMF: 'MD',
  posAMF: 'MO', posLWF: 'EI', posRWF: 'ED', posSS: 'SD', posCF: 'DC',
};
// scripts/main.py MAPEO_GRUPOS: the market's position group.
const POSITION_GROUP = {
  PT: 'Arqueros', DFC: 'Defensores', LI: 'Defensores', LD: 'Defensores',
  MCD: 'Mediocampistas', MC: 'Mediocampistas', MI: 'Mediocampistas', MD: 'Mediocampistas', MO: 'Mediocampistas',
  DC: 'Delanteros', SD: 'Delanteros', EI: 'Delanteros', ED: 'Delanteros',
};

/**
 * Everything the market sheet shows besides the attributes, read from the edited sheet under the catalog's keys, so
 * the market shows the player as the PES editor left him: name, age, body, foot, nationalities, registered position
 * and its group, reputation, the positions map, skills, COM styles, playing style and injury resistance.
 * Weak foot goes in stats. A value the sheet does not have keeps the catalog's.
 */
function traitsFromSheet(get) {
  const traits = {};
  const put = (key, value) => { if (value !== undefined && value !== null && value !== '') traits[key] = value; };
  const num = field => { const v = Number(get(field)); return Number.isFinite(v) ? v : undefined; };
  put('Name', get('name') ? String(get('name')) : undefined);
  put('Age', num('age'));
  put('Height', num('height'));
  put('Weight', num('weight'));
  const left = get('strongFootLeft');
  if (left !== undefined) put('Foot', left ? 'Izquierdo' : 'Derecho');
  put('Country1', num('country'));
  put('Country2', num('country2'));
  const position = MAPEO_POS_ID[get('registeredPosition')];
  if (position) { put('POS_NOMBRE', position); put('Grupo', POSITION_GROUP[position]); }
  put('Reputation', num('reputation'));
  for (const [field, key] of Object.entries(APTITUDE_KEYS)) put(`Aptitude${key}`, num(field));
  for (const f of TRAIT_FIELDS) {
    const value = get(f.name);
    if (value !== undefined) traits[f.csv] = Boolean(value);
  }
  put('PlayingStyle', PLAYING_STYLE_BY_ID[get('playingStyle')]);
  const injury = num('injuryResistance');
  if (injury >= 1 && injury <= 3) traits.InjuryResistance = injury;
  return traits;
}

export function poolEntryFromSheet({ id, get, appPlayer, position }) {
  const stats = Object.fromEntries(STAT_FIELDS.map(field => [catalogKey(field), Number(get(field))]));
  return {
    id: Number(id),
    name: String(get('name') || appPlayer?.Name || `Jugador ${id}`),
    age: Number(get('age') ?? appPlayer?.Age) || 0,
    position,
    ovr: editedRating(get) ?? originalOvrOf(appPlayer),
    originalOvr: originalOvrOf(appPlayer),
    stats,
    traits: traitsFromSheet(get),
  };
}

const average = (values) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);

/**
 * Catalog with the published pool laid over it: edited attributes, radar and OVR, and `isYouthProspect`. The rest of
 * the app (cards, player sheet, bench average) reads these players as usual. Returns new objects; the input is kept.
 */
export function applyYouthDraft(players, draft) {
  const pool = Array.isArray(draft?.pool) ? draft.pool : [];
  if (!pool.length || !Array.isArray(players)) return players;
  const byId = new Map(pool.map(entry => [String(entry?.id), entry]));
  return players.map(player => {
    const entry = byId.get(String(player.Id));
    if (!entry) return player;
    // A pool published before traits existed has none: the catalog's skills stay until it is published again.
    const merged = { ...player, ...(entry.stats || {}), ...(entry.traits || {}) };
    const radar = Object.fromEntries(Object.entries(RADAR_STATS).map(([key, fields]) => [
      key, average(fields.map(field => Number(merged[field]) || 40)),
    ]));
    return {
      ...merged,
      ...radar,
      // Search and sorting by name use the edited name.
      ...(merged.Name ? { searchableName: normalizarString(merged.Name), Name_lower: String(merged.Name).toLowerCase() } : {}),
      OVR_CALCULADO: Number(entry.ovr) || player.OVR_CALCULADO,
      OVR_ORIGINAL: originalOvrOf(player),
      isYouthProspect: true,
    };
  });
}

const picksOf = draft => (draft?.picks && typeof draft.picks === 'object' ? draft.picks : {});

/** Pool ids nobody picked yet: they cannot be signed on the regular market. */
export function unpickedPoolIds(draft) {
  const picked = new Set(Object.values(picksOf(draft)).map(String));
  return new Set([...youthDraftPoolIds(draft)].filter(id => !picked.has(id)));
}

/** After the first pick the pool is fixed: republishing would change what the clubs already chose from. */
export const isPoolLocked = draft => Object.keys(picksOf(draft)).length > 0;

/** The first team of the order that has not picked yet, or null when everyone did. */
export function nextTeamToPick(draft) {
  const picks = picksOf(draft);
  return (Array.isArray(draft?.order) ? draft.order : []).find(teamId => picks[teamId] === undefined) ?? null;
}

/**
 * Whether the marked candidates can be published: at least one per club, at most YOUTH_DRAFT_MAX_POOL.
 * @returns {{ ok: boolean, reason: string }}
 */
export function publishCheck({ validCount, teamCount }) {
  const minimum = Math.max(1, teamCount);
  if (validCount < minimum) return { ok: false, reason: `Faltan promesas: hay ${validCount} válidas y los clubes son ${minimum}.` };
  if (validCount > YOUTH_DRAFT_MAX_POOL) return { ok: false, reason: `Hay ${validCount} promesas: el máximo es ${YOUTH_DRAFT_MAX_POOL}.` };
  return { ok: true, reason: '' };
}

// ── Ensayo ──────────────────────────────────────────────────────────────────────────────────────────────────────
// A rehearsal of the draft for the admins: config/youthDraftTest, same shape as config/youthDraft. Its picks only
// land in that document (no lock, no transfer, no budget), so admins play every club. Nobody else is shown it.

export const youthDraftTestPath = appId => `artifacts/${appId}/public/data/config/youthDraftTest`;

/**
 * The picks after `teamId` takes `playerId` in the rehearsal, with the market function's checks (turn, one pick per
 * club, in the pool, not taken). Throws an Error with the message to show.
 */
export function rehearsalPick(draft, teamId, playerId) {
  const picks = draft?.picks && typeof draft.picks === 'object' ? draft.picks : {};
  const id = String(playerId);
  if (!draft) throw new Error('No hay ensayo publicado.');
  if (draft.turnTeamId !== teamId) throw new Error('Ese club no tiene el turno.');
  if (picks[teamId] !== undefined) throw new Error('Ese club ya eligió en el ensayo.');
  if (!youthDraftPoolIds(draft).has(id)) throw new Error('Ese jugador no está en el ensayo.');
  if (Object.values(picks).some(pick => String(pick) === id)) throw new Error('Esa promesa ya la eligió otro club.');
  return { ...picks, [teamId]: Number(playerId) };
}

/** The picks after undoing `teamId`'s rehearsal pick. */
export function rehearsalUndo(draft, teamId) {
  const picks = draft?.picks && typeof draft.picks === 'object' ? { ...draft.picks } : {};
  if (picks[teamId] === undefined) throw new Error('Ese club no eligió en el ensayo.');
  delete picks[teamId];
  return picks;
}
