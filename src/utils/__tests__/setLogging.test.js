import { describe, it, expect } from 'vitest';
import { needsReps, canToggleSet, editSet } from '../setLogging';

const BENCH = { id: 'bench', name: 'Bench Press', reps: 10 };
const PUSHUP = { id: 'pushup', name: 'Push-up', reps: 12, isBodyweight: true };
const PLANK = { id: 'plank', name: 'Plank', isPlank: true };
const ROWERG = { id: 'rowerg', name: 'Rowing (RowErg)', reps: 500, metric: 'distance' };
const set = (extra = {}) => ({ weightKg: 55, reps: '', rpe: 8, time: '', meters: '', timeText: '', done: false, isExtra: false, ...extra });

describe('needsReps', () => {
  it('is true for weights and bodyweight, not for planks and distance', () => {
    expect([BENCH, PUSHUP, PLANK, ROWERG].map(needsReps)).toEqual([true, true, false, false]);
  });
});

describe('canToggleSet', () => {
  it('refuses a rep-based set without reps', () => {
    for (const reps of ['', '0', 0, '-3', undefined, null]) {
      expect(canToggleSet(BENCH, set({ reps }))).toBe(false);
      expect(canToggleSet(PUSHUP, set({ reps }))).toBe(false);
    }
  });

  it('allows it once reps are in, extra sets included', () => {
    expect(canToggleSet(BENCH, set({ reps: '8' }))).toBe(true);
    expect(canToggleSet(BENCH, set({ reps: '5', isExtra: true }))).toBe(true);
    expect(canToggleSet(BENCH, set({ isExtra: true }))).toBe(false);
  });

  it('always allows taking a tick back', () => {
    expect(canToggleSet(BENCH, set({ done: true }))).toBe(true);
    expect(canToggleSet(BENCH, set({ done: true, reps: '8' }))).toBe(true);
  });

  it('leaves plank and distance sets as they are', () => {
    expect(canToggleSet(PLANK, set())).toBe(true);
    expect(canToggleSet(ROWERG, set())).toBe(true);
  });
});

describe('editSet', () => {
  it('unticks a ticked set when its reps are cleared or set to 0', () => {
    expect(editSet(BENCH, set({ done: true, reps: '8' }), 'reps', '')).toMatchObject({ reps: '', done: false });
    expect(editSet(BENCH, set({ done: true, reps: '8' }), 'reps', '0').done).toBe(false);
  });

  it('keeps the tick on any other edit', () => {
    expect(editSet(BENCH, set({ done: true, reps: '8' }), 'reps', '9')).toMatchObject({ reps: '9', done: true });
    expect(editSet(BENCH, set({ done: true, reps: '8' }), 'weightKg', '60')).toMatchObject({ weightKg: '60', done: true });
    expect(editSet(PLANK, set({ done: true, time: 45 }), 'time', '').done).toBe(true);
    expect(editSet(ROWERG, set({ done: true, meters: '500' }), 'meters', '').done).toBe(true);
  });

  it('never ticks a set by itself, and never fills in the target', () => {
    expect(editSet(BENCH, set(), 'reps', '8').done).toBe(false);
    expect(editSet(BENCH, set({ reps: '8' }), 'reps', '').reps).toBe('');
  });
});
