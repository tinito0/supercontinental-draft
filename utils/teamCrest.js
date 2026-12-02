import { DEFAULT_LOGO } from './constants.js';

/**
 * A team's crest URL, safe to put in <img src>. Some teams were saved with Windows separators
 * ("\Logos_equipos\x.webp"), which browsers do not resolve as a path. Pure; tests/teamCrest.test.js.
 */
export function teamCrestUrl(team) {
  const raw = String(team?.logoUrl || '').trim();
  if (!raw) return DEFAULT_LOGO;
  return raw.replace(/\\/g, '/');
}

/** The HD copy of the crest, uploaded for the signing images; the site's crest when there is none. */
export function teamCrestHdUrl(team) {
  const hd = String(team?.crestHdUrl || '').trim();
  return hd ? hd.replace(/\\/g, '/') : teamCrestUrl(team);
}
