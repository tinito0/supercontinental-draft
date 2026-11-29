// Concurrent editing (pes/conflicts.js). SYNTHETIC: operations as plain objects, no Firestore.
import { orderSavedOps, basedOnFor, findConflicts, resolveConflicts, PesConflictError } from '../../pes/conflicts.js';
import { opKey } from '../../components/pes/opKeys.js';

const set = (id, value, extra = {}) => ({ id, type: 'bin.player.set', target: { playerId: 7 }, field: 'speed', value, state: 'saved', ...extra });

describe('orderSavedOps', () => {
  it('orders by server time, then by position in the save', () => {
    const ops = [{ id: 'b', createdAtMs: 2000, seq: 1 }, { id: 'a', createdAtMs: 1000, seq: 9e12 }, { id: 'c', createdAtMs: 2000, seq: 0 }];
    expect(orderSavedOps(ops).map(o => o.id)).toEqual(['a', 'c', 'b']);
  });

  it('puts a save still without server time last', () => {
    expect(orderSavedOps([{ id: 'p' }, { id: 'x', createdAtMs: 5 }]).map(o => o.id)).toEqual(['x', 'p']);
  });
});

describe('findConflicts', () => {
  const draft = (value, basedOn, group = 'g1') => ({ type: 'bin.player.set', target: { playerId: 7 }, field: 'speed', value, basedOn, group, clientId: `c${value}` });

  it('remembers the saved op a draft was made on', () => {
    expect(basedOnFor(draft(80), [set('s1', 70)], opKey)).toBe('s1');
    expect(basedOnFor(draft(80), [], opKey)).toBeNull();
  });

  it('flags a field someone saved after the draft was made', () => {
    const [c] = findConflicts([draft(80, 's1')], [set('s1', 70), set('s2', 75, { actorUid: 'otro' })], opKey);
    expect(c.theirs.id).toBe('s2');
    expect(c.mine.value).toBe(80);
  });

  it('ignores unchanged history, equal values, other fields and old drafts', () => {
    expect(findConflicts([draft(80, 's1')], [set('s1', 70)], opKey)).toEqual([]);
    expect(findConflicts([draft(75, 's1')], [set('s1', 70), set('s2', 75)], opKey)).toEqual([]);
    expect(findConflicts([{ ...draft(80, null), field: 'stamina' }], [set('s2', 75)], opKey)).toEqual([]);
    const old = draft(80, 's1'); delete old.basedOn;
    expect(findConflicts([old], [set('s2', 75)], opKey)).toEqual([]);
  });

  it('a field nobody had saved conflicts once someone saves it', () => {
    expect(findConflicts([draft(80, null)], [set('s2', 75)], opKey)).toHaveLength(1);
  });
});

describe('resolveConflicts', () => {
  const mine = { type: 'bin.player.set', target: { playerId: 7 }, field: 'speed', value: 80, basedOn: 's1', group: 'g1', clientId: 'a' };
  const twin = { type: 'edit.player.set', target: { playerId: 7 }, field: 'speed', value: 80, basedOn: null, group: 'g1', clientId: 'b' };
  const other = { type: 'bin.player.set', target: { playerId: 8 }, field: 'speed', value: 60, basedOn: null, group: 'g2', clientId: 'c' };
  const conflicts = findConflicts([mine, twin, other], [set('s1', 70), set('s2', 75)], opKey);

  it('asks while a conflict has no answer', () => {
    expect(() => resolveConflicts([mine, twin, other], conflicts)).toThrow(PesConflictError);
  });

  it('«theirs» drops the whole edit, EDIT twin included; «mine» keeps it', () => {
    expect(resolveConflicts([mine, twin, other], conflicts, { [conflicts[0].key]: 'theirs' }).map(d => d.clientId)).toEqual(['c']);
    expect(resolveConflicts([mine, twin, other], conflicts, { [conflicts[0].key]: 'mine' })).toHaveLength(3);
  });
});
