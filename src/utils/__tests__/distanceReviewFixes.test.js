import { describe, it, expect } from 'vitest';
import {
  isLoadedDistance, normalizeDistanceTarget, formatDistanceSets, buildPrescription,
} from '../../data/exerciseCatalog';
import { applySubstitutions, blockedExerciseIds } from '../exerciseSubstitutions';
import { buildGenerationPlan, buildTemplates } from '../programGenerator';
import { formatForCoach } from '../coachExport';

describe('knee and hip pain cover the HYROX lunge and jump stations', () => {
  for (const region of ['knees', 'hips']) {
    it(`${region}: blocks sandbag lunges and burpee broad jumps, keeps running`, () => {
      const blocked = blockedExerciseIds({ [region]: 'moderate' }, {});
      expect(blocked.has('sandbaglunge')).toBe(true);
      expect(blocked.has('burpeebj')).toBe(true);
      expect(blocked.has('run')).toBe(false);
    });

    it(`${region}: swaps them if the model picks them anyway`, () => {
      const out = applySubstitutions(
        [{ id: 'sandbaglunge', name: 'Sandbag Lunges' }, { id: 'burpeebj', name: 'Burpee Broad Jumps' }],
        { [region]: 'moderate' },
      );
      expect(out.map(e => e.id)).toEqual(['stepup', 'skierg']);
    });
  }

  it('leaves them in at mild pain', () => {
    expect(blockedExerciseIds({ knees: 'mild' }, {}).has('sandbaglunge')).toBe(false);
  });

  it('keeps sandbag lunges out of the generator pool for moderate knee pain', () => {
    const plan = buildGenerationPlan({
      goal: 'fat_loss', equipment: 'full_gym', painRegions: { knees: 'moderate' },
    });
    const ids = plan.pool.map(e => e.id);
    expect(ids).not.toContain('sandbaglunge');
    expect(ids).not.toContain('burpeebj');
  });
});

describe('isLoadedDistance', () => {
  it('ergs and runs carry no load; sleds, carries and sandbags do', () => {
    for (const id of ['skierg', 'rowerg', 'bikeerg', 'run', 'burpeebj']) expect(isLoadedDistance(id), id).toBe(false);
    for (const id of ['sledpush', 'sledpull', 'farmerscarry', 'sandbaglunge']) expect(isLoadedDistance(id), id).toBe(true);
  });
  it('falls back to startKg for unknown ids', () => {
    expect(isLoadedDistance({ id: 'custom', startKg: 20 })).toBe(true);
    expect(isLoadedDistance({ id: 'custom', startKg: 0 })).toBe(false);
  });
});

describe('normalizeDistanceTarget', () => {
  it('forces repMin = repMax = reps on distance work', () => {
    expect(normalizeDistanceTarget({ id: 'sledpush', reps: 25, repMin: 8, repMax: 12 }))
      .toMatchObject({ reps: 25, repMin: 25, repMax: 25 });
  });
  it('leaves strength exercises alone', () => {
    const ex = { id: 'bench', reps: 8, repMin: 6, repMax: 10 };
    expect(normalizeDistanceTarget(ex)).toBe(ex);
  });
  it('fills a missing target from the catalog', () => {
    expect(normalizeDistanceTarget({ id: 'rowerg' }).reps).toBe(buildPrescription('rowerg').reps);
  });
});

describe('coach sees distance and time, not "0 reps"', () => {
  it('formats logged distance sets', () => {
    expect(formatDistanceSets([1000, 1000], [240, 250])).toBe('1 km, 1 km in 4:00, 4:10');
    expect(formatDistanceSets([25, 25], [0, 0])).toBe('25 m, 25 m');
    expect(formatDistanceSets([], [])).toBe('—');
  });

  it('formatForCoach prints metres and time for a logged SkiErg', () => {
    const skierg = { id: 'skierg', name: 'SkiErg', sets: 2, reps: 1000, startKg: 0, isBodyweight: false, rpe: 8 };
    const text = formatForCoach({
      unit: 'kg', currentWeek: 3, activeExercises: [skierg],
      todayExDone: ['skierg'],
      todayExDetails: { skierg: { setsCompleted: 2, setsPrescribed: 2, maxWeight: 0, repsPerSet: [0, 0], metersPerSet: [1000, 1000], timePerSet: [240, 250] } },
    });
    expect(text).toContain('SkiErg: 2/2 sets — 1 km, 1 km in 4:00, 4:10');
    expect(text).not.toMatch(/SkiErg: 0kg/);
    expect(text).not.toMatch(/SkiErg[^\n]*RPE target/);
  });
});

describe('knee pain covers plyometrics', () => {
  it('blocks box jumps, jump squats and burpees at moderate knee pain', () => {
    const blocked = blockedExerciseIds({ knees: 'moderate' }, {});
    for (const id of ['boxjump', 'jumpsquat', 'burpees']) expect(blocked.has(id), id).toBe(true);
  });

  it('swaps them for no-landing alternatives', () => {
    const out = applySubstitutions(
      [{ id: 'boxjump' }, { id: 'jumpsquat' }, { id: 'burpees' }], { knees: 'moderate' },
    );
    expect(out.map(e => e.id)).toEqual(['stepup', 'glute', 'mtnclimp']);
  });

  it('never produces two copies of the same substitute', () => {
    const out = applySubstitutions(
      [{ id: 'lunge' }, { id: 'boxjump' }, { id: 'sandbaglunge' }, { id: 'bench' }], { knees: 'moderate' },
    );
    const ids = out.map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['stepup', 'bench']);
  });
});

describe('generator keeps substitutes aligned and sensible', () => {
  it('can skip dedupe so results stay index-aligned', () => {
    const out = applySubstitutions([{ id: 'lunge' }, { id: 'boxjump' }], { knees: 'moderate' }, { dedupe: false });
    expect(out.map(e => e.id)).toEqual(['stepup', 'stepup']);
  });

  it('a sandbag lunge that slips through becomes step-ups with step-up reps, not 50', () => {
    const a = { equipment: 'full_gym', level: 'intermediate', sessionLength: 60, goal: 'fat_loss', trainingDays: ['mon', 'wed', 'fri'], painRegions: { knees: 'moderate' } };
    const plan = buildGenerationPlan(a);
    const e = (id, reps = 10) => ({ id, sets: 3, reps, repMin: reps, repMax: reps, restSec: 120, rpe: 8, note: '' });
    const day = [e('legpress'), e('bench'), e('bbrow'), e('rdl'), e('sandbaglunge', 50), e('lunge')];
    const { templates } = buildTemplates({ sessions: ['mon', 'wed', 'fri'].map(d => ({ day: d, title: 'X', exercises: day })) }, plan, a);
    const ids = templates.mon.exercises.map(x => x.id);
    expect(ids).not.toContain('sandbaglunge');
    expect(new Set(ids).size).toBe(ids.length);
    const step = templates.mon.exercises.find(x => x.id === 'stepup');
    expect(step).toBeTruthy();
    expect(step.reps).toBe(10);
  });
});
