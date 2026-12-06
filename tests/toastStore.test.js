import { closeStatus, dismissSigning, getSignings, getStatus, pushSigning, resetToasts, showStatus } from '../utils/toastStore.js';

const signing = id => ({ toastId: id, playerId: id, playerName: `P${id}` });

describe('toastStore', () => {
  beforeEach(() => { vi.useFakeTimers(); resetToasts(); });
  afterEach(() => { resetToasts(); vi.useRealTimers(); });

  it('closes a status message after 3 s, but keeps a loading one', () => {
    showStatus('success', 'Fichado');
    expect(getStatus()).toEqual({ type: 'success', text: 'Fichado' });
    vi.advanceTimersByTime(3000);
    expect(getStatus().text).toBe('');

    showStatus('loading', 'Fichando…');
    vi.advanceTimersByTime(10000);
    expect(getStatus().text).toBe('Fichando…');
  });

  it('a new message restarts the timer of the previous one', () => {
    showStatus('loading', 'Fichando…');
    showStatus('success', 'Listo');
    vi.advanceTimersByTime(2999);
    expect(getStatus().text).toBe('Listo');
    vi.advanceTimersByTime(1);
    expect(getStatus().text).toBe('');
  });

  it('keeps the two newest signings, each gone after 4 s', () => {
    pushSigning(signing(1));
    vi.advanceTimersByTime(1000);
    pushSigning(signing(2));
    pushSigning(signing(3));
    expect(getSignings().map(t => t.toastId)).toEqual([3, 2]);
    vi.advanceTimersByTime(3000);
    expect(getSignings().map(t => t.toastId)).toEqual([3, 2]);
    vi.advanceTimersByTime(1000);
    expect(getSignings()).toEqual([]);
  });

  it('dismisses by hand and keeps references when nothing changes', () => {
    pushSigning(signing(1));
    dismissSigning(1);
    const empty = getSignings();
    dismissSigning(1);
    expect(getSignings()).toBe(empty);
    const status = getStatus();
    closeStatus();
    expect(getStatus()).toBe(status);
  });
});
