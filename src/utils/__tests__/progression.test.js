import { describe, it, expect } from 'vitest';
import {
  workingWeight, recordWeight, nextSuggestion, suggestionLabel, isAssisted, isHarder,
} from '../progression';
import { formatForCoach } from '../coachExport';

const set = (weightKg, reps, extra = {}) => ({ weightKg, reps, rpe: 8, done: true, isExtra: false, ...extra });
const extraSet = (weightKg, reps, extra = {}) => set(weightKg, reps, { isExtra: true, ...extra });

const BENCH = { id: 'bench', name: 'Bench Press', sets: 3, reps: 10, repMin: 6, repMax: 10, rpe: 8, startKg: 40 };
const DIP = { ...BENCH, id: 'assisted_chest_dip', name: 'Assisted Chest Dip', startKg: 30 };
const badge = (sets, ex = BENCH) => suggestionLabel(nextSuggestion(sets, ex), ex);

describe('bench at 6-10 reps', () => {
  it('55 x 8, 7, 6 plus an extra 60 x 5: default 55, same weight, record 60', () => {
    const sets = [set(55, 8), set(55, 7), set(55, 6), extraSet(60, 5)];
    expect(workingWeight(sets, BENCH)).toBe(55);
    expect(badge(sets)).toBe('= SAME');
    expect(recordWeight(sets, BENCH)).toBe(60);
  });

  it('55 x 10, 10, 10: add weight', () => {
    expect(badge([set(55, 10), set(55, 10), set(55, 10)])).toBe('↑ ADD WEIGHT');
  });

  it('55 x 5, 5, 4: lighter', () => {
    expect(badge([set(55, 5), set(55, 5), set(55, 4)])).toBe('↓ LIGHTER');
  });
});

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

describe('nextSuggestion', () => {
  it('needs every prescribed set done, at the working weight, at the top of the range', () => {
    expect(nextSuggestion([set(55, 12), set(55, 11), set(55, 10)], BENCH)).toBe('increase');
    expect(nextSuggestion([set(55, 10), set(55, 10), set(55, 9)], BENCH)).toBe('repeat');
    expect(nextSuggestion([set(55, 10), set(55, 10), set(50, 10)], BENCH)).toBe('repeat');
    expect(nextSuggestion([set(55, 10), set(55, 10), set(55, '', { done: false })], BENCH)).toBe('repeat');
  });

  it('judges "too heavy" by the first set at the working weight only', () => {
    expect(nextSuggestion([set(55, 5), set(55, 8), set(55, 8)], BENCH)).toBe('deload');
    expect(nextSuggestion([set(55, 6), set(55, 5), set(55, 4)], BENCH)).toBe('repeat');
    // The heavier first set is not the working weight.
    expect(nextSuggestion([set(60, 5), set(55, 7), set(55, 6)], BENCH)).toBe('repeat');
  });

  it('never lets RPE cause an increase; RPE 10 holds one back', () => {
    expect(nextSuggestion([set(55, 7, { rpe: 6 }), set(55, 7, { rpe: 6 }), set(55, 7, { rpe: 6 })], BENCH)).toBe('repeat');
    expect(nextSuggestion([set(55, 10), set(55, 10), set(55, 10, { rpe: 10 })], BENCH)).toBe('repeat');
    expect(nextSuggestion([set(55, 10, { rpe: 9 }), set(55, 10, { rpe: 9 }), set(55, 10, { rpe: 9 })], BENCH)).toBe('increase');
    expect(nextSuggestion([set(55, 5, { rpe: 10 }), set(55, 5), set(55, 4)], BENCH)).toBe('deload');
  });

  it('does not look at extra sets', () => {
    const full = [set(55, 10), set(55, 10), set(55, 10)];
    expect(nextSuggestion([...full, extraSet(60, 3, { rpe: 10 })], BENCH)).toBe('increase');
    expect(nextSuggestion([...full, extraSet(60, 0)], BENCH)).toBe('increase');
    expect(nextSuggestion([set(55, '', { done: false }), extraSet(60, 12)], BENCH)).toBe('repeat');
  });

  it('is null when a ticked prescribed set has no reps, so planks and distance get no badge', () => {
    expect(nextSuggestion([set(55, 10), set(55, 0), set(55, 10)], BENCH)).toBeNull();
    expect(nextSuggestion([set(0, 0, { time: 60 }), set(0, 0, { time: 45 })], { id: 'plank', name: 'Plank', isPlank: true })).toBeNull();
    expect(nextSuggestion([set(80, 0, { meters: 25 })], { id: 'sledpush', name: 'Sled Push', reps: 25 })).toBeNull();
  });

  it('uses the single target for both ends when there is no range', () => {
    const fixed = { id: 'squat', name: 'Barbell Squat', reps: 10 };
    expect(nextSuggestion([set(80, 10), set(80, 10), set(80, 10)], fixed)).toBe('increase');
    expect(nextSuggestion([set(80, 10), set(80, 9), set(80, 8)], fixed)).toBe('repeat');
    expect(nextSuggestion([set(80, 9), set(80, 9), set(80, 9)], fixed)).toBe('deload');
  });
});

describe('assisted exercises, where the kg is help', () => {
  it('goes by the word "assisted" in the name', () => {
    expect([DIP, { name: 'Band-assisted Pull-up' }, { name: 'ASSISTED DIP' }].every(isAssisted)).toBe(true);
    expect([BENCH, { name: 'Unassisted Dip' }, {}, undefined].some(isAssisted)).toBe(false);
  });

  it('says to take less help at the top of the range, and more below it', () => {
    expect(badge([set(30, 10), set(30, 10), set(30, 10)], DIP)).toBe('↓ LESS ASSIST');
    expect(badge([set(30, 8), set(30, 7), set(30, 6)], DIP)).toBe('= SAME');
    expect(badge([set(30, 4), set(30, 4), set(30, 3)], DIP)).toBe('↑ MORE ASSIST');
  });

  it('counts a lower number as the record and as progress', () => {
    const sets = [set(30, 8), set(30, 8), set(30, 7), extraSet(25, 4)];
    expect(recordWeight(sets, DIP)).toBe(25);
    expect(recordWeight(sets, BENCH)).toBe(30);
    expect(isHarder(25, 30, DIP)).toBe(true);
    expect(isHarder(35, 30, DIP)).toBe(false);
    expect(isHarder(35, 30, BENCH)).toBe(true);
  });

  it('takes the lower one on a tie', () => {
    expect(workingWeight([set(30, 8), set(25, 6)], DIP)).toBe(25);
  });
});

describe('recordWeight', () => {
  it('skips sets that were not ticked or carry no load', () => {
    expect(recordWeight([set(55, 8), set(70, 1, { done: false })], BENCH)).toBe(55);
    expect(recordWeight([set(0, 8), set(30, 8)], DIP)).toBe(30);
    expect(recordWeight([set(0, 12)], BENCH)).toBe(0);
    expect(recordWeight([], BENCH)).toBe(0);
  });
});

describe('suggestionLabel', () => {
  it('is null without a suggestion', () => {
    expect(suggestionLabel(undefined, BENCH)).toBeNull();
    expect(suggestionLabel(null, DIP)).toBeNull();
  });

  it('is what the coach export prints, without a fixed step', () => {
    const text = formatForCoach({
      name: 'A', unit: 'kg', currentWeek: 5, totalSessions: 1, activeExercises: [BENCH, DIP, { ...BENCH, id: 'ohp', name: 'Overhead Press' }],
      liftWeights: { bench: 55, assisted_chest_dip: 30, ohp: 25 }, overloadSuggestions: { bench: 'increase', assisted_chest_dip: 'increase' },
    });
    expect(text).toMatch(/Bench Press: 55kg .*↑ ADD WEIGHT/);
    expect(text).toMatch(/Assisted Chest Dip: 30kg .*↓ LESS ASSIST/);
    expect(text).toMatch(/Overhead Press: 25kg .*\(no recommendation yet\)/);
    expect(text).not.toMatch(/57\.5|32\.5/);
  });
});
