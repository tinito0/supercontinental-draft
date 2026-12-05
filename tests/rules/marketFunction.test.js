// The market Edge Function logic (supabase/functions/_shared/market.js) run against the Firestore
// emulator through the same REST client it uses in production. Run with: npm run test:rules
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, updateDoc } from 'firebase/firestore';
import { createFirestore } from '../../supabase/functions/_shared/firestoreRest.js';
import { handleMarketAction, MarketError } from '../../supabase/functions/_shared/market.js';
import { DEFAULT_BUDGET } from '../../utils/constants.js';

const PROJECT = 'demo-scl';
const APP = 'scl-draft-2025';
const base = `artifacts/${APP}`;
const BUDGET = DEFAULT_BUDGET;
// [Precio (M), Age, OVR, Name, POS, Country]
const catalog = {
  7511: [10, 25, 80, 'Delantero', 'DC', 1],
  8000: [50, 31, 85, 'Veterano', 'MC', 2],
  9000: [150, 25, 80, 'Caro', 'DC', 3],
  9100: [60, 25, 80, 'Medio', 'MC', 4],
  7000: [0.3, 19, 56, 'Promesa', 'DC', 1],
  7001: [0.3, 20, 58, 'Promesa B', 'MC', 1],
  7002: [0.4, 25, 55, 'Mayor', 'DC', 1],
};

let env;
const firestore = createFirestore({
  projectId: PROJECT,
  baseUrl: `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'}/v1`,
  getAccessToken: async () => 'owner',
});
// Fake verifier for migrateAccount: the token "google:<uid>" is a Google sign-in of <uid>, anything else a password one.
const verifyIdToken = async token => {
  const [provider, uid] = String(token).split(':');
  if (!uid) throw new Error('bad token');
  return { uid, provider: provider === 'google' ? 'google.com' : 'password' };
};
const call = (uid, body, { isAdmin = false } = {}) => handleMarketAction({ firestore, appId: APP, catalog, user: { uid, isAdmin }, body, verifyIdToken });
const sign = (uid, playerId, isFranchise = false) => call(uid, { action: 'sign', playerId, isFranchise });
const accept = (uid, offerId = 'o1') => call(uid, { action: 'acceptOffer', offerId });

async function read(path) {
  let data = null;
  await env.withSecurityRulesDisabled(async ctx => { data = (await getDoc(doc(ctx.firestore(), path))).data() ?? null; });
  return data;
}
async function readAll(path) {
  let rows = [];
  await env.withSecurityRulesDisabled(async ctx => { rows = (await getDocs(collection(ctx.firestore(), path))).docs.map(d => d.data()); });
  return rows;
}
const seed = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.firestore()));
const setMarket = status => seed(db => setDoc(doc(db, `${base}/public/data/config/market`), { status }));
const expectMarketError = (promise, message) => expect(promise).rejects.toSatisfy(e => e instanceof MarketError && message.test(e.message));

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules: 'rules_version = "2"; service cloud.firestore { match /{d=**} { allow read, write: if false; } }' } });
});
afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await seed(async db => {
    for (const uid of ['seller', 'buyer', 'mallory']) {
      await setDoc(doc(db, `${base}/public/data/teams/${uid}`), { teamName: `Team ${uid}`, userId: uid, budget: BUDGET, roster: [] });
      await setDoc(doc(db, `${base}/users/${uid}/profile/data`), { teamName: `Team ${uid}`, budget: BUDGET });
    }
    await setDoc(doc(db, `${base}/public/data/config/market`), { status: 'open' });
    await setDoc(doc(db, `${base}/public/data/player_locks/7511`), { lockedBy: 'seller', teamName: 'Team seller', isFranchise: false });
    await setDoc(doc(db, `${base}/public/data/teams/seller`), { roster: [{ Id: '7511' }] }, { merge: true });
    await setDoc(doc(db, `${base}/public/data/offers/o1`), { playerId: 7511, senderId: 'buyer', targetTeamId: 'seller', offerAmount: 11000000, status: 'pending', history: [] });
  });
});

describe('sign', () => {
  it('locks the player for the caller, publishes the signing and touches the team', async () => {
    await expect(sign('mallory', 9100)).resolves.toMatchObject({ playerId: 9100, playerName: 'Medio' });
    expect(await read(`${base}/public/data/player_locks/9100`)).toMatchObject({ lockedBy: 'mallory', teamName: 'Team mallory', isFranchise: false });
    const feed = await readAll(`${base}/public/data/transfers`);
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ playerId: 9100, teamId: 'mallory', price: 60, isFranchise: false });
    expect(feed[0].timestamp).toBeTruthy();
    expect((await read(`${base}/public/data/teams/mallory`)).marketUpdatedAt).toBeTruthy();
  });

  it('charges the catalog price against the base budget, signed players and pending offers', async () => {
    await sign('mallory', 9000); // 150 M of 200 M
    await expectMarketError(sign('mallory', 9100), /presupuesto/); // 60 M > 50 M left
    await seed(db => setDoc(doc(db, `${base}/public/data/offers/o9`), { playerId: 1, senderId: 'buyer', targetTeamId: 'x', offerAmount: 150000000, status: 'pending' }));
    await expectMarketError(sign('buyer', 9100), /presupuesto/); // 200 − 150 committed < 60
  });

  it('refuses a player that is already locked, or unknown', async () => {
    await expectMarketError(sign('mallory', 7511), /bloqueado por Team seller/);
    await expectMarketError(sign('seller', 7511), /ya es tuyo/);
    await expect(sign('mallory', 123456)).rejects.toMatchObject({ status: 404 });
  });

  it('respects the market state: closed, whitelist, admin and franchise-only windows', async () => {
    await setMarket('closed');
    await expectMarketError(sign('mallory', 9100), /cerrado/);
    await expect(call('mallory', { action: 'sign', playerId: 9100 }, { isAdmin: true })).resolves.toBeTruthy();
    await seed(db => updateDoc(doc(db, `${base}/public/data/teams/buyer`), { inWhitelist: true }));
    await expect(sign('buyer', 9000)).resolves.toBeTruthy();

    await setMarket('FranchiseMarket');
    await expectMarketError(sign('seller', 8000), /Solo se permiten fichajes de Jugadores Franquicia/);
    await expect(sign('seller', 8000, true)).resolves.toMatchObject({ isFranchise: true });
  });

  it('allows one franchise signing per season, only for eligible players, at no cost', async () => {
    await sign('mallory', 9000); // leaves 50 M, less than the 50 M + franchise player's price
    await expectMarketError(sign('mallory', 9100, true), /requisitos/); // age 25
    await expect(sign('mallory', 8000, true)).resolves.toMatchObject({ isFranchise: true });
    expect(await read(`${base}/users/mallory/profile/data`)).toMatchObject({ franchisePlayerUsed: true, franchisePlayerId: 8000 });
    expect(await read(`${base}/public/data/player_locks/8000`)).toMatchObject({ isFranchise: true });
    await seed(db => setDoc(doc(db, `${base}/public/data/player_locks/8000`), { lockedBy: 'x' }));
    await expectMarketError(sign('mallory', 8000, true), /bloqueado/);
  });

  it('only one of two managers signing the same player at once gets it', async () => {
    const results = await Promise.allSettled([sign('buyer', 9100), sign('mallory', 9100)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const owner = (await read(`${base}/public/data/player_locks/9100`)).lockedBy;
    expect(['buyer', 'mallory']).toContain(owner);
    expect(await readAll(`${base}/public/data/transfers`)).toHaveLength(1);
  });
});

describe('acceptOffer', () => {
  it('the seller accepts: exact budgets, lock, rosters, offer, feed, and other offers closed', async () => {
    await seed(db => setDoc(doc(db, `${base}/public/data/offers/o2`), { playerId: 7511, senderId: 'mallory', targetTeamId: 'seller', offerAmount: 10500000, status: 'pending', history: [] }));
    await expect(accept('seller')).resolves.toMatchObject({ amount: 11000000 });

    expect((await read(`${base}/public/data/teams/buyer`)).budget).toBe(BUDGET + 10000000 - 11000000);
    expect((await read(`${base}/public/data/teams/seller`)).budget).toBe(BUDGET + 10850000 - 10000000);
    expect((await read(`${base}/public/data/teams/buyer`)).roster.map(p => p.Id)).toEqual(['7511']);
    expect((await read(`${base}/public/data/teams/seller`)).roster).toEqual([]);
    expect(await read(`${base}/public/data/player_locks/7511`)).toMatchObject({ lockedBy: 'buyer', isFranchise: false });
    expect(await read(`${base}/public/data/offers/o1`)).toMatchObject({ status: 'accepted' });
    expect((await read(`${base}/public/data/offers/o1`)).history.at(-1)).toMatchObject({ type: 'accepted', teamId: 'seller' });
    expect(await read(`${base}/public/data/offers/o2`)).toMatchObject({ status: 'rejected' });
    const feed = await readAll(`${base}/public/data/transfers`);
    expect(feed[0]).toMatchObject({ type: 'transfer', teamId: 'buyer', fromTeamId: 'seller', price: 11, sellerReceives: 10.85, transferFee: 0.15 });
    // The buyer's committed funds no longer include o2's 10.5 M.
    await expect(sign('mallory', 9000)).resolves.toBeTruthy();
  });

  it("drops the seller's private copy of the player, so exports and the seller's app agree at once", async () => {
    await seed(db => setDoc(doc(db, `${base}/users/seller/cart/7511`), { Id: 7511, Precio: 10, isFranchise: false }));
    await accept('seller');
    expect(await read(`${base}/users/seller/cart/7511`)).toBeNull();
  });

  it('a forged negative pending offer does not free the manager budget', async () => {
    await seed(db => setDoc(doc(db, `${base}/public/data/offers/neg`), { playerId: 1, senderId: 'mallory', targetTeamId: 'x', offerAmount: -1e12, status: 'pending' }));
    await sign('mallory', 9000); // 150 M of 200 M
    await expectMarketError(sign('mallory', 9100), /presupuesto/); // still only 50 M left
  });

  it('an expired pending offer no longer holds the buyer money', async () => {
    await seed(db => setDoc(doc(db, `${base}/public/data/offers/old`), {
      playerId: 1, senderId: 'mallory', targetTeamId: 'x', offerAmount: 100000000, status: 'pending', expiresAtMs: Date.now() - 1000,
    }));
    await expect(sign('mallory', 9000)).resolves.toBeTruthy(); // 150 M of 200 M: the expired 100 M is not held
  });

  it('an expired offer cannot be accepted', async () => {
    await seed(db => updateDoc(doc(db, `${base}/public/data/offers/o1`), { expiresAtMs: Date.now() - 1000 }));
    await expectMarketError(accept('seller'), /venció/);
    expect(await read(`${base}/public/data/player_locks/7511`)).toMatchObject({ lockedBy: 'seller' });
  });

  it('only the party whose turn it is can accept', async () => {
    await expect(accept('buyer')).rejects.toMatchObject({ status: 403 });
    await expect(accept('mallory')).rejects.toMatchObject({ status: 403 });
    await seed(db => updateDoc(doc(db, `${base}/public/data/offers/o1`), { status: 'countered', counterAmount: 11500000 }));
    await expect(accept('seller')).rejects.toMatchObject({ status: 403 });
    await expect(accept('buyer')).resolves.toMatchObject({ amount: 11500000 });
    expect((await read(`${base}/public/data/teams/buyer`)).budget).toBe(BUDGET + 10000000 - 11500000);
  });

  it('enforces the amount limits with the catalog price', async () => {
    await seed(db => updateDoc(doc(db, `${base}/public/data/offers/o1`), { offerAmount: 11600000 }));
    await expectMarketError(accept('seller'), /límites/);
    await seed(db => updateDoc(doc(db, `${base}/public/data/offers/o1`), { offerAmount: 9000000 }));
    await expectMarketError(accept('seller'), /límites/);
  });

  it("checks the buyer's liquid funds, ownership and franchise status", async () => {
    await seed(db => updateDoc(doc(db, `${base}/public/data/teams/buyer`), { budget: 5000000 }));
    await expectMarketError(accept('seller'), /fondos/);
    await seed(async db => {
      await updateDoc(doc(db, `${base}/public/data/teams/buyer`), { budget: BUDGET });
      await updateDoc(doc(db, `${base}/public/data/player_locks/7511`), { isFranchise: true });
    });
    await expectMarketError(accept('seller'), /franquicia/);
    await seed(db => updateDoc(doc(db, `${base}/public/data/player_locks/7511`), { isFranchise: false, lockedBy: 'mallory' }));
    await expectMarketError(accept('seller'), /ya no pertenece/);
  });

  it('cannot accept the same offer twice', async () => {
    await accept('seller');
    await expectMarketError(accept('seller'), /ya no es válida/);
  });
});

describe('membership approval', () => {
  it('a team waiting for approval cannot sign, and cannot sell or buy through an offer', async () => {
    await seed(db => updateDoc(doc(db, `${base}/public/data/teams/mallory`), { approved: false }));
    await expectMarketError(sign('mallory', 9100), /aprobado/);
    await seed(db => updateDoc(doc(db, `${base}/public/data/teams/buyer`), { approved: false }));
    await expectMarketError(accept('seller'), /aprobado/);
  });
});

describe('acceptOffer: market state and names', () => {
  it('refuses to accept while the market is closed for the accepting team', async () => {
    await setMarket('closed');
    await expectMarketError(accept('seller'), /cerrado/);
    await seed(db => updateDoc(doc(db, `${base}/public/data/teams/seller`), { inWhitelist: true }));
    await expect(accept('seller')).resolves.toMatchObject({ amount: 11000000 });
  });

  it('takes names, crests and player data from the teams and the catalog, not from the offer', async () => {
    await seed(db => updateDoc(doc(db, `${base}/public/data/offers/o1`), {
      senderTeamName: 'Team seller', senderTeamLogo: 'https://evil.example/x.png', playerName: 'Fake', playerOvr: 99,
    }));
    await accept('seller');
    expect(await read(`${base}/public/data/player_locks/7511`)).toMatchObject({ lockedBy: 'buyer', teamName: 'Team buyer' });
    const [feed] = await readAll(`${base}/public/data/transfers`);
    expect(feed).toMatchObject({ teamName: 'Team buyer', teamLogo: '', playerName: 'Delantero', playerOvr: 80, playerId: 7511 });
  });
});

describe('release', () => {
  const release = (uid, playerId = 7511) => call(uid, { action: 'release', playerId });

  it('frees the player and closes the open offers that held buyers money', async () => {
    await seed(async db => {
      await setDoc(doc(db, `${base}/users/seller/cart/7511`), { Id: 7511, Precio: 10 });
      await setDoc(doc(db, `${base}/public/data/transfers/s1`), { playerId: 7511, teamId: 'seller', type: 'signing' });
      await setDoc(doc(db, `${base}/public/data/transfers/t1`), { playerId: 7511, teamId: 'seller', fromTeamId: 'x', type: 'transfer' });
    });
    await expect(release('seller')).resolves.toMatchObject({ playerId: 7511 });

    expect(await read(`${base}/public/data/player_locks/7511`)).toBeNull();
    expect(await read(`${base}/users/seller/cart/7511`)).toBeNull();
    expect(await read(`${base}/public/data/transfers/s1`)).toBeNull();
    expect(await read(`${base}/public/data/transfers/t1`)).not.toBeNull();
    expect((await read(`${base}/public/data/teams/seller`)).roster).toEqual([]);
    const offer = await read(`${base}/public/data/offers/o1`);
    expect(offer).toMatchObject({ status: 'rejected' });
    expect(offer.history.at(-1)).toMatchObject({ title: 'El jugador fue liberado' });
    // The buyer's 11 M are no longer held: 200 − 150 = 50 M left for a 50 M player.
    await expect(sign('buyer', 9000)).resolves.toBeTruthy();
    await expect(sign('buyer', 8000)).resolves.toBeTruthy();
  });

  it('only the owner releases, and franchise players are not released', async () => {
    await expectMarketError(release('mallory'), /ya no está en tu plantel/);
    await expectMarketError(release('seller', 9100), /ya no está en tu plantel/);
    await seed(db => updateDoc(doc(db, `${base}/public/data/player_locks/7511`), { isFranchise: true }));
    await expectMarketError(release('seller'), /Franquicia/);
    expect(await read(`${base}/public/data/player_locks/7511`)).toMatchObject({ lockedBy: 'seller' });
  });

  it('is refused while the market is closed', async () => {
    await setMarket('closed');
    await expectMarketError(release('seller'), /mercado está cerrado/);
    expect(await read(`${base}/public/data/player_locks/7511`)).toMatchObject({ lockedBy: 'seller' });
  });
});

describe('migrateAccount (old email account → Google account)', () => {
  const migrate = (oldUid, newIdToken) => call(oldUid, { action: 'migrateAccount', newIdToken });

  it('moves profile, team, locks, cart, offers and transfers to the Google account', async () => {
    await seed(async db => {
      await setDoc(doc(db, `${base}/users/seller/cart/7511`), { Id: 7511, Precio: 10, isFranchise: false });
      await setDoc(doc(db, `${base}/public/data/transfers/t1`), { playerId: 7511, teamId: 'seller', type: 'signing' });
    });
    await expect(migrate('seller', 'google:gseller')).resolves.toMatchObject({ from: 'seller', to: 'gseller', players: 1 });

    expect(await read(`${base}/public/data/player_locks/7511`)).toMatchObject({ lockedBy: 'gseller' });
    expect(await read(`${base}/public/data/teams/gseller`)).toMatchObject({ teamName: 'Team seller', userId: 'gseller', budget: BUDGET });
    expect(await read(`${base}/public/data/teams/seller`)).toBeNull();
    expect(await read(`${base}/users/gseller/profile/data`)).toMatchObject({ teamName: 'Team seller', providers: ['google.com'], migratedFrom: 'seller' });
    expect(await read(`${base}/users/seller/profile/data`)).toMatchObject({ migratedTo: 'gseller' });
    expect(await read(`${base}/users/gseller/cart/7511`)).toMatchObject({ Id: 7511 });
    expect(await read(`${base}/users/seller/cart/7511`)).toBeNull();
    expect(await read(`${base}/public/data/offers/o1`)).toMatchObject({ targetTeamId: 'gseller', senderId: 'buyer' });
    expect(await read(`${base}/public/data/transfers/t1`)).toMatchObject({ teamId: 'gseller' });
  });

  it('refuses a non-Google account, an account that already has a team, and a second migration', async () => {
    await expectMarketError(migrate('seller', 'password:other'), /Google/);
    await expectMarketError(migrate('seller', 'google:buyer'), /ya tiene su propio equipo/);
    await expectMarketError(migrate('seller', 'nonsense'), /no es válida/);
    await migrate('seller', 'google:gseller');
    await expectMarketError(migrate('seller', 'google:other'), /no tiene un equipo|ya fue migrado/);
  });
});

describe('transferClub («Cambiar manager», admin only)', () => {
  const transfer = (body, opts = { isAdmin: true }) => call('admin', { action: 'transferClub', ...body }, opts);

  beforeEach(async () => {
    await seed(async db => {
      // A new manager who just signed in: pending and empty.
      await setDoc(doc(db, `${base}/public/data/teams/nuevo`), { teamName: 'Equipo nuevo', userId: 'nuevo', approved: false, budget: BUDGET });
      await setDoc(doc(db, `${base}/users/nuevo/profile/data`), { teamName: 'Equipo nuevo', userId: 'nuevo', providers: ['google.com'] });
      await setDoc(doc(db, `${base}/users/seller/cart/7511`), { Id: 7511 });
      await setDoc(doc(db, `${base}/users/seller/scout_searches/s1`), { query: 'DC' });
      await setDoc(doc(db, `${base}/public/data/league_content/club-seller`), { body: 'Historia', profile: { manager: 'Viejo' } });
      await setDoc(doc(db, `${base}/public/data/broadcast/overlay`), { homeTeamId: 'seller', awayTeamId: 'buyer' });
      await setDoc(doc(db, `${base}/pes_workspaces/ws1`), { draftMap: { seller: 101, buyer: 102 } });
    });
  });

  it('moves the club, its page, overlay, scouting and Draft → PES slot to the pending account', async () => {
    await expect(transfer({ fromUid: 'seller', toUid: 'nuevo', managerName: 'Juan' }))
      .resolves.toMatchObject({ players: 1, offers: 1, clubPage: true, overlay: true, pesWorkspaces: 1 });
    expect(await read(`${base}/public/data/teams/nuevo`)).toMatchObject({ teamName: 'Team seller', userId: 'nuevo', budget: BUDGET });
    expect(await read(`${base}/public/data/teams/seller`)).toBeNull();
    expect(await read(`${base}/public/data/player_locks/7511`)).toMatchObject({ lockedBy: 'nuevo' });
    expect(await read(`${base}/public/data/offers/o1`)).toMatchObject({ targetTeamId: 'nuevo' });
    expect(await read(`${base}/users/nuevo/cart/7511`)).toMatchObject({ Id: 7511 });
    expect(await read(`${base}/users/nuevo/scout_searches/s1`)).toMatchObject({ query: 'DC' });
    expect(await read(`${base}/users/seller/scout_searches/s1`)).toBeNull();
    expect(await read(`${base}/public/data/league_content/club-nuevo`)).toMatchObject({ body: 'Historia', profile: { manager: 'Juan' } });
    expect(await read(`${base}/public/data/league_content/club-seller`)).toBeNull();
    expect(await read(`${base}/public/data/broadcast/overlay`)).toMatchObject({ homeTeamId: 'nuevo', awayTeamId: 'buyer' });
    expect(await read(`${base}/pes_workspaces/ws1`)).toMatchObject({ draftMap: { nuevo: 101, buyer: 102 } });
    expect(await read(`${base}/users/seller/profile/data`)).toMatchObject({ clubTransferredTo: 'nuevo' });
  });

  it('refuses a non-admin and an approved target, and changes nothing', async () => {
    await expectMarketError(transfer({ fromUid: 'seller', toUid: 'nuevo' }, { isAdmin: false }), /administrador/);
    await expectMarketError(transfer({ fromUid: 'seller', toUid: 'buyer' }), /pendiente/);
    expect(await read(`${base}/public/data/teams/seller`)).toMatchObject({ teamName: 'Team seller' });
    expect(await read(`${base}/public/data/player_locks/7511`)).toMatchObject({ lockedBy: 'seller' });
  });
});

describe('youth draft', () => {
  const draftPath = `${base}/public/data/config/youthDraft`;
  const setDraft = (data = {}) => seed(db => setDoc(doc(db, draftPath), {
    pool: [{ id: 7000, ovr: 85 }, { id: 7001, ovr: 84 }, { id: 7002, ovr: 86 }],
    order: ['seller', 'buyer', 'mallory'],
    turnTeamId: 'buyer',
    picks: {},
    ...data,
  }));
  const pick = (uid, playerId) => call(uid, { action: 'pickYouthDraft', playerId });
  const undo = (uid, teamId, isAdmin = true) => call(uid, { action: 'undoYouthDraftPick', teamId }, { isAdmin });

  it('the team with the turn takes a prospect for free, even with the market closed, and the turn closes', async () => {
    await setDraft();
    await setMarket('closed');
    await expect(pick('buyer', 7000)).resolves.toMatchObject({ playerId: 7000 });
    expect(await read(`${base}/public/data/player_locks/7000`)).toMatchObject({ lockedBy: 'buyer', isDraftee: true, isFranchise: false });
    expect(await read(draftPath)).toMatchObject({ turnTeamId: null, picks: { buyer: 7000 } });
    const feed = await readAll(`${base}/public/data/transfers`);
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ playerId: 7000, teamId: 'buyer', price: 0, isDraftee: true });
  });

  it('refuses without the turn, outside the pool, a taken prospect, a second pick and an ineligible player', async () => {
    await setDraft();
    await expectMarketError(pick('mallory', 7000), /turno/);
    await expectMarketError(pick('buyer', 9100), /no está en el draft/);
    await setDraft({ picks: { seller: 7001 } });
    await seed(db => setDoc(doc(db, `${base}/public/data/player_locks/7001`), { lockedBy: 'seller', isDraftee: true }));
    await expectMarketError(pick('buyer', 7001), /ya fue elegida/);
    await setDraft({ turnTeamId: 'seller', picks: { seller: 7001 } });
    await expectMarketError(pick('seller', 7000), /ya eligió/);
    await setDraft();
    await expectMarketError(pick('buyer', 7002), /requisitos/);
    expect(await read(`${base}/public/data/player_locks/7000`)).toBeNull();
  });

  it('writes the published name of a renamed prospect in the feed', async () => {
    await setDraft({ pool: [{ id: 7000, ovr: 85, name: 'JJ Gabriel' }] });
    await expect(pick('buyer', 7000)).resolves.toMatchObject({ playerName: 'JJ Gabriel' });
    expect((await readAll(`${base}/public/data/transfers`))[0]).toMatchObject({ playerName: 'JJ Gabriel' });
  });

  it('keeps every prospect of the pool out of the regular market, picked or not', async () => {
    await setDraft();
    await expectMarketError(sign('mallory', 7000), /draft de promesas/);
    await expectMarketError(sign('mallory', 7001, true), /draft de promesas/);
  });

  it('a pick cannot be released or sold', async () => {
    await setDraft();
    await pick('buyer', 7000);
    await expectMarketError(call('buyer', { action: 'release', playerId: 7000 }), /promesas no se pueden liberar/);
    await seed(db => setDoc(doc(db, `${base}/public/data/offers/o2`), { playerId: 7000, senderId: 'seller', targetTeamId: 'buyer', offerAmount: 1000000, status: 'pending', history: [] }));
    await expectMarketError(accept('buyer', 'o2'), /promesas no son transferibles/);
  });

  it('reads the pool from the private document and makes only the chosen sheet public', async () => {
    const poolPath = `${base}/public/data/config/youthDraftPool`;
    await setDraft({ pool: [], poolSize: 2 });
    await seed(db => setDoc(doc(db, poolPath), { pool: [{ id: 7000, ovr: 85, name: 'JJ Gabriel' }, { id: 7001, ovr: 84 }] }));
    await expectMarketError(sign('mallory', 7001), /draft de promesas/);
    await expect(pick('buyer', 7000)).resolves.toMatchObject({ playerName: 'JJ Gabriel' });
    const draft = await read(draftPath);
    expect(draft.pickedPool).toEqual([{ id: 7000, ovr: 85, name: 'JJ Gabriel' }]);
    expect(draft.pool).toEqual([]);
    await undo('admin', 'buyer');
    expect((await read(draftPath)).pickedPool).toEqual([]);
  });

  it('the admin undoes a pick: lock, feed and roster entry go, and the turn goes back to that team', async () => {
    await setDraft();
    await pick('buyer', 7000);
    await seed(db => setDoc(doc(db, `${base}/public/data/teams/buyer`), { roster: [{ Id: '7000' }] }, { merge: true }));
    await expectMarketError(undo('buyer', 'buyer', false), /administrador/);
    await expect(undo('admin', 'buyer')).resolves.toMatchObject({ teamId: 'buyer', playerId: 7000 });
    expect(await read(`${base}/public/data/player_locks/7000`)).toBeNull();
    expect(await read(draftPath)).toMatchObject({ turnTeamId: 'buyer', picks: {} });
    expect(await readAll(`${base}/public/data/transfers`)).toHaveLength(0);
    expect((await read(`${base}/public/data/teams/buyer`)).roster).toEqual([]);
    await expectMarketError(undo('admin', 'buyer'), /no eligió/);
  });
});

describe('request validation', () => {
  it('rejects unknown actions and malformed ids', async () => {
    await expectMarketError(call('mallory', { action: 'nope' }), /desconocida/);
    await expectMarketError(call('mallory', { action: 'sign', playerId: '../x' }), /inválido/);
    await expectMarketError(call('mallory', { action: 'acceptOffer', offerId: 'a/b' }), /inválida/);
  });
});

describe('locks index (public/data/locks_index/current)', () => {
  const indexPath = `${base}/public/data/locks_index/current`;
  const locksNow = async () => {
    let rows = {};
    await env.withSecurityRulesDisabled(async ctx => {
      const snap = await getDocs(collection(ctx.firestore(), `${base}/public/data/player_locks`));
      rows = Object.fromEntries(snap.docs.map(d => [d.id, d.data()]));
    });
    return rows;
  };

  it('follows signing, accepting an offer and releasing, entry by entry, without touching the others', async () => {
    const { sameLocks } = await import('../../supabase/functions/_shared/locksIndex.js');
    // A complete copy, as the admin's browser leaves it.
    await seed(db => setDoc(doc(db, indexPath), { complete: true, locks: { 7511: { lockedBy: 'seller', teamName: 'Team seller', lockedAt: null, isFranchise: false, isDraftee: false } } }));

    await sign('mallory', 9100);
    let index = await read(indexPath);
    expect(index.complete).toBe(true);
    expect(index.locks['9100']).toMatchObject({ lockedBy: 'mallory', teamName: 'Team mallory', isFranchise: false });
    expect(index.locks['7511']).toMatchObject({ lockedBy: 'seller' });
    expect(index.updatedAt).toBeTruthy();

    await accept('seller');
    index = await read(indexPath);
    expect(index.locks['7511']).toMatchObject({ lockedBy: 'buyer', teamName: 'Team buyer' });

    await call('mallory', { action: 'release', playerId: 9100 });
    index = await read(indexPath);
    expect(index.locks['9100']).toBeUndefined();
    expect(sameLocks(index.locks, await locksNow())).toBe(true);
  });

  it('a missing copy is started incomplete, so managers keep reading player_locks', async () => {
    await sign('mallory', 9100);
    const index = await read(indexPath);
    expect(index.complete).toBeUndefined();
    expect(Object.keys(index.locks)).toEqual(['9100']);
  });

  it('two managers signing different players at once both land in the copy', async () => {
    await seed(db => setDoc(doc(db, indexPath), { complete: true, locks: {} }));
    await Promise.all([sign('mallory', 9100), sign('buyer', 8000)]);
    const index = await read(indexPath);
    expect(Object.keys(index.locks).sort()).toEqual(['8000', '9100']);
  });
});
