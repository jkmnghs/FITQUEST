import { describe, it, expect } from 'vitest';
import { workingWeight } from '../progression';

const set = (weightKg, reps, extra = {}) => ({ weightKg, reps, rpe: 8, done: true, isExtra: false, ...extra });
const extraSet = (weightKg, reps) => set(weightKg, reps, { isExtra: true });

describe('workingWeight', () => {
  it('ignores a heavier extra set', () => {
    expect(workingWeight([set(55, 8), set(55, 7), set(55, 6), extraSet(60, 5)])).toBe(55);
  });

  it('is the weight of most sets, not the heaviest or the last one', () => {
    expect(workingWeight([set(60, 5), set(55, 8), set(55, 8)])).toBe(55);
    expect(workingWeight([set(50, 10), set(55, 8), set(55, 7), set(50, 10), set(55, 6)])).toBe(55);
  });

  it('takes the heavier one on a tie, in any order', () => {
    expect(workingWeight([set(55, 8), set(60, 6)])).toBe(60);
    expect(workingWeight([set(60, 6), set(55, 8)])).toBe(60);
    expect(workingWeight([set(50, 10), set(55, 8), set(60, 6)])).toBe(60);
  });

  it('does not count sets that were not ticked', () => {
    expect(workingWeight([set(55, 8), set(60, 0, { done: false }), set(60, 0, { done: false })])).toBe(55);
  });

  it('is 0 without a load, and null when only extra sets were done', () => {
    expect(workingWeight([set(0, 12), set(0, 10)])).toBe(0);
    expect(workingWeight([set(55, 0, { done: false }), extraSet(60, 5)])).toBeNull();
    expect(workingWeight([])).toBeNull();
  });
});
