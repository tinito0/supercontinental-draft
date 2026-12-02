// Ensayo del draft de promesas (utils/youthDraft.js rehearsalPick/rehearsalUndo): the checks of the market function,
// applied to config/youthDraftTest. Pure: plain objects.
import { rehearsalPick, rehearsalUndo, youthDraftTestPath, youthDraftPath } from '../utils/youthDraft.js';

const draft = (extra = {}) => ({ pool: [{ id: 10 }, { id: 20 }], order: ['a', 'b'], picks: {}, turnTeamId: 'a', ...extra });

describe('rehearsal', () => {
  it('lives next to the real draft, in its own document', () => {
    expect(youthDraftTestPath('app')).toBe(youthDraftPath('app').replace(/youthDraft$/, 'youthDraftTest'));
  });

  it('records the pick of the club with the turn', () => {
    expect(rehearsalPick(draft(), 'a', 10)).toEqual({ a: 10 });
  });

  it('refuses what the market function refuses', () => {
    expect(() => rehearsalPick(null, 'a', 10)).toThrow(/No hay ensayo/);
    expect(() => rehearsalPick(draft(), 'b', 10)).toThrow(/turno/);
    expect(() => rehearsalPick(draft({ picks: { a: 20 } }), 'a', 10)).toThrow(/ya eligió/);
    expect(() => rehearsalPick(draft(), 'a', 99)).toThrow(/no está/);
    expect(() => rehearsalPick(draft({ turnTeamId: 'b', picks: { a: 10 } }), 'b', 10)).toThrow(/otro club/);
  });

  it('undoes a pick', () => {
    expect(rehearsalUndo(draft({ picks: { a: 10, b: 20 } }), 'a')).toEqual({ b: 20 });
    expect(() => rehearsalUndo(draft(), 'a')).toThrow(/no eligió/);
  });
});
