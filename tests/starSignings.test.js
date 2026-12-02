// Fichajes estrella (utils/starSignings.js). Pure: transfer objects and a catalog slice.
import { STAR_SIGNING_MIN_PRICE, isNewSigning, recordSigning, starSignings } from '../utils/starSignings.js';
import { signingImageName } from '../utils/signingImage.js';

const ts = ms => ({ toMillis: () => ms });
const catalog = { 10: [45, 24, 88, 'Catálogo Diez', 'DC', 1] };

describe('starSignings', () => {
  const transfers = [
    { id: 'a', playerId: 10, playerName: 'Diez', price: STAR_SIGNING_MIN_PRICE, teamId: 't1', teamName: 'Uno', timestamp: ts(1000) },
    { id: 'b', playerId: 11, playerName: 'Once', price: 80, playerOvr: 91, playerPosition: 'MO', fromTeamId: 't2', fromTeamName: 'Dos', teamId: 't1', teamName: 'Uno', timestamp: ts(2000) },
    { id: 'c', playerId: 12, playerName: 'Barato', price: 12, teamId: 't1', timestamp: ts(3000) },
    { id: 'd', playerId: 13, playerName: 'Franquicia', price: 0, isFranchise: true, teamId: 't1', timestamp: ts(4000) },
    { id: 'e', playerId: 14, playerName: 'Promesa', price: 99, isDraftee: true, teamId: 't1', timestamp: ts(5000) },
  ];

  it('keeps only the expensive moves, newest first', () => {
    expect(starSignings(transfers, catalog).map(s => s.id)).toEqual(['b', 'a']);
  });

  it('takes OVR and position from the transfer, or from the catalog for a market signing', () => {
    const [b, a] = starSignings(transfers, catalog);
    expect(b).toMatchObject({ ovr: 91, pos: 'MO', fromTeamName: 'Dos' });
    expect(a).toMatchObject({ ovr: 88, pos: 'DC', fromTeamId: null, name: 'Diez' });
    expect(starSignings(transfers, null)[1]).toMatchObject({ ovr: null, pos: '' });
  });

  it('finds the record and tags the new ones', () => {
    const list = starSignings(transfers, catalog);
    expect(recordSigning(list).id).toBe('b');
    expect(recordSigning([])).toBeNull();
    expect(isNewSigning(list[0], 2000 + 1000)).toBe(true);
    expect(isNewSigning(list[0], 2000 + 4 * 24 * 3600 * 1000)).toBe(false);
  });
});

it('names the image file after the player', () => {
  expect(signingImageName({ name: 'Anísio Cabral' }, 'story')).toBe('fichaje-anisio-cabral-story.png');
});
