// Fichajes estrella for the league site's /mercado: the market's expensive signings and transfers, not every move.
// Transfers come from artifacts/{APP_ID}/public/data/transfers (written by the market function, public-read);
// a signing from the market does not store the player's OVR or position, so they come from the market catalog
// (supabase/functions/_shared/catalog.json: id → [price, age, OVR, name, position, …]). Pure; tests/starSignings.test.js.

/** Price, in millions, from which a move counts as a star signing: about the 1 % most expensive players. */
export const STAR_SIGNING_MIN_PRICE = 30;

/** How long a star signing is tagged as new on the page. */
export const NEW_SIGNING_MS = 72 * 60 * 60 * 1000;

const millis = (timestamp) => {
  if (!timestamp) return null;
  if (typeof timestamp.toMillis === 'function') return timestamp.toMillis();
  if (typeof timestamp.seconds === 'number') return timestamp.seconds * 1000;
  const parsed = Date.parse(timestamp);
  return Number.isNaN(parsed) ? null : parsed;
};

/**
 * The star signings, newest first. Franchise picks and youth-draft picks cost nothing and never count.
 * @param {object[]} transfers transfer documents ({ id, playerId, playerName, price, teamId, teamName, fromTeamId, … })
 * @param {Record<string, any[]>|null} catalog market catalog by player id, or null while it loads
 * @returns {{ id: string, playerId: string, name: string, ovr: number|null, pos: string, price: number,
 *   teamId: string, teamName: string, fromTeamId: string|null, fromTeamName: string|null, at: number|null }[]}
 */
export function starSignings(transfers, catalog = null, minPrice = STAR_SIGNING_MIN_PRICE) {
  return (Array.isArray(transfers) ? transfers : [])
    .filter(t => !t.isFranchise && !t.isDraftee && Number(t.price) >= minPrice)
    .map((t) => {
      const entry = catalog?.[String(t.playerId)];
      const ovr = Number(t.playerOvr) || Number(entry?.[2]) || null;
      return {
        id: String(t.id),
        playerId: String(t.playerId),
        name: t.playerName || entry?.[3] || 'Jugador',
        ovr,
        pos: t.playerPosition || entry?.[4] || '',
        price: Number(t.price),
        teamId: t.teamId || '',
        teamName: t.teamName || 'Club',
        fromTeamId: t.fromTeamId || null,
        fromTeamName: t.fromTeamName || null,
        at: millis(t.timestamp),
      };
    })
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || b.price - a.price);
}

/** The most expensive one (the record), or null. Ties go to the earlier. */
export function recordSigning(signings) {
  return (signings || []).reduce((best, s) => (!best || s.price > best.price || (s.price === best.price && (s.at ?? 0) < (best.at ?? 0)) ? s : best), null);
}

export const isNewSigning = (signing, now = Date.now()) => signing?.at != null && now - signing.at < NEW_SIGNING_MS;
