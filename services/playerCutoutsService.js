import { deleteField, doc, FieldPath, getDoc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
// The light connection (config/firebaseCore.js): /mercado is public and must not pull in Auth and Storage.
import { db } from '../config/firebaseCore.js';
import { APP_ID } from '../utils/constants.js';
import { LEAGUE_CONTENT_COLLECTION } from '../utils/leagueContent.js';

/* Players' cut-out photos for the signing images: one public document, league_content/player_cutouts, with
   players.{gameId} = { url, name, updatedAt }. The admin writes it (firestore.rules: league_content is public read,
   admin write); the images live in the league-media bucket (services/leagueMediaService.js). */

export const PLAYER_CUTOUTS_DOC = 'player_cutouts';
const ref = () => doc(db, `artifacts/${APP_ID}/public/data/${LEAGUE_CONTENT_COLLECTION}`, PLAYER_CUTOUTS_DOC);

/** @returns {Record<string, { url: string, name: string, updatedAt: number }>} */
const playersOf = snap => (snap.exists() ? snap.data()?.players || {} : {});

export async function savePlayerCutout(playerId, { url, name }) {
  await setDoc(ref(), { players: { [String(playerId)]: { url, name: name || '', updatedAt: Date.now() } } }, { merge: true });
}

export async function removePlayerCutout(playerId) {
  await updateDoc(ref(), new FieldPath('players', String(playerId)), deleteField());
}

/** The cut-out's URL for one player, or null. Read once when a signing image is drawn. */
export async function getPlayerCutoutUrl(playerId) {
  const entry = playersOf(await getDoc(ref()))[String(playerId)];
  return entry?.url || null;
}

/** Live list for the admin section. */
export function listenPlayerCutouts(onChange, onError) {
  return onSnapshot(ref(), snap => onChange(playersOf(snap)), onError);
}
