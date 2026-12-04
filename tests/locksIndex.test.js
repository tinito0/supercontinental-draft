// Pure helpers of the locks copy (supabase/functions/_shared/locksIndex.js); the writes run on the emulator in
// tests/rules/marketFunction.test.js.
import { indexEntry, indexLocks, lockFieldPath, sameLocks, writeLocksIndex } from '../supabase/functions/_shared/locksIndex.js';

describe('locks index', () => {
  it('keeps only what the draft reads, normalised', () => {
    expect(indexEntry({ lockedBy: 'u', teamName: 'T', extra: 1 })).toEqual({ lockedBy: 'u', teamName: 'T', lockedAt: null, isFranchise: false, isDraftee: false });
  });

  it('compares a copy with player_locks', () => {
    const locks = { 1: { lockedBy: 'a', teamName: 'A' }, 2: { lockedBy: 'b', isFranchise: true } };
    expect(sameLocks(indexLocks(locks), locks)).toBe(true);
    expect(sameLocks(indexLocks(locks), { ...locks, 3: { lockedBy: 'c' } })).toBe(false);
    expect(sameLocks({ ...indexLocks(locks), 1: { ...indexEntry(locks[1]), lockedBy: 'z' } }, locks)).toBe(false);
    expect(sameLocks(undefined, {})).toBe(true);
  });

  it('writes a masked set: changed entries set, deleted ones only in the mask', () => {
    const writes = [];
    writeLocksIndex({ set: (path, data, opts) => writes.push({ path, data, opts }) }, 'p', { 10: { lockedBy: 'a' }, 20: null });
    expect(lockFieldPath(10)).toBe('locks.`10`');
    expect(writes).toHaveLength(1);
    expect(writes[0].data.locks).toEqual({ 10: indexEntry({ lockedBy: 'a' }) });
    expect(writes[0].opts.mask).toEqual(['locks.`10`', 'locks.`20`']);
    expect(writes[0].opts.serverTimestamps).toEqual(['updatedAt']);
    writeLocksIndex({ set: () => writes.push('x') }, 'p', {});
    expect(writes).toHaveLength(1);
  });
});
