import { describe, it, expect } from 'vitest';
import {
  applySessionsPerWeek, withSessionCount, describeSessionsPerWeek, slotsForCount, sessionInProgress,
} from '../sessionsPerWeek';
import { completeWeekIfDone, resolveWeekDays, sessionsNeededIn, unfilePlan, weekSlots } from '../week';
import { resolveSession, templateForDay, slotNumber, sortedTrainingDays } from '../session';
import { isStreakBroken } from '../gameLogic';

// Monday 2026-09-21 .. Sunday 2026-09-27; next Monday 2026-09-28.
const at = day => new Date(2026, 8, day, 10);
const on = day => at(day).toDateString();
const THURSDAY = at(24);
const NEXT_MONDAY = at(28);

const PUSH = { title: 'PUSH', sessionMinutes: 60, exercises: [{ id: 'bench', name: 'Bench Press', sets: 3, reps: 10 }] };
const PULL = { title: 'PULL', sessionMinutes: 60, exercises: [{ id: 'dbrow', name: 'DB Bent-Over Row', sets: 3, reps: 10 }] };
const LEGS = { title: 'LEGS', sessionMinutes: 60, exercises: [{ id: 'squat', name: 'Barbell Squat', sets: 3, reps: 10 }] };

/** A week record from [slot, day of September] pairs. */
const record = (sessions, extra = {}) => ({
  count: sessions.length,
  completed: false,
  completedDays: sessions.map(([dayKey]) => dayKey),
  dates: sessions.map(([, day]) => on(day)),
  sessions: sessions.map(([dayKey, day]) => ({ dayKey, date: on(day) })),
  ...extra,
});

/** Three sessions a week, in week 5, with the given sessions done this week. */
function threeAWeek(sessions = [], extra = {}) {
  return {
    sessionsPerWeek: 3,
    trainingDays: ['mon', 'wed', 'fri'],
    assessment: { completed: true, trainingDays: ['mon', 'wed', 'fri'], daysPerWeek: 3 },
    dayTemplates: { mon: PUSH, wed: PULL, fri: LEGS },
    currentWeek: 5,
    currentWeekStartDate: on(21),
    perfectWeeks: 4,
    streak: 10,
    lastDate: sessions.length ? on(sessions[sessions.length - 1][1]) : 'Fri Sep 18 2026',
    todayExDone: [], todayExDetails: {}, todaySessionFinished: false, sessionStartTime: null,
    weekProgress: {
      4: {
        count: 3, completed: true, completedDays: ['mon', 'wed', 'fri'],
        sessions: [
          { dayKey: 'mon', date: 'Mon Sep 14 2026' },
          { dayKey: 'wed', date: 'Wed Sep 16 2026' },
          { dayKey: 'fri', date: 'Fri Sep 18 2026' },
        ],
      },
      ...(sessions.length || extra.skippedDays ? { 5: record(sessions, extra) } : {}),
    },
  };
}

/** Log one more session the way finishSession records it. */
function finish(state, dayKey, day) {
  const w = state.currentWeek;
  const wp = state.weekProgress[w] || record([]);
  return completeWeekIfDone({
    ...state,
    streak: state.streak + 1,
    lastDate: on(day),
    weekProgress: {
      ...state.weekProgress,
      [w]: {
        ...wp,
        count: wp.count + 1,
        completedDays: [...wp.completedDays, dayKey],
        dates: [...wp.dates, on(day)],
        sessions: [...wp.sessions, { dayKey, date: on(day) }],
      },
    },
  }, { now: at(day) });
}

const chips = (state, week, now) => resolveWeekDays(state, week, sortedTrainingDays(state), now)
  .map(d => `${d.label}:${d.dayKey}${d.done ? ' done' : d.skipped ? ' missed' : d.current ? ' next' : ''}`);

describe('3 to 2 sessions a week', () => {
  it('keeps the first two slots, so Session 2 keeps its program', () => {
    const next = applySessionsPerWeek(threeAWeek(), 2, THURSDAY);
    expect(next.trainingDays).toEqual(['mon', 'wed']);
    expect(templateForDay(next, 'mon').title).toBe('PUSH');
    expect(templateForDay(next, 'wed').title).toBe('PULL');
  });

  it('updates the target, the slots and the assessment together', () => {
    const next = applySessionsPerWeek(threeAWeek(), 2, THURSDAY);
    expect(next.sessionsPerWeek).toBe(2);
    expect(next.trainingDays).toHaveLength(next.sessionsPerWeek);
    expect(next.assessment).toEqual({ completed: true, trainingDays: ['mon', 'wed'], daysPerWeek: 2 });
  });

  it('hides Session 3 without deleting it', () => {
    const next = applySessionsPerWeek(threeAWeek(), 2, THURSDAY);
    expect(next.dayTemplates.fri).toEqual(LEGS);
  });

  it('with Session 1 done: 1/2, Session 2 is next, and finishing it completes the week', () => {
    const next = applySessionsPerWeek(threeAWeek([['mon', 21]]), 2, THURSDAY);
    expect(next.currentWeek).toBe(5);
    expect(next.weekProgress[5].count).toBe(1);
    expect(chips(next, 5, THURSDAY)).toEqual(['1:mon done', '2:wed next']);
    expect(resolveSession(next, { now: THURSDAY })).toMatchObject({ dayKey: 'wed', title: 'PULL', isRestDay: false });

    const done = finish(next, 'wed', 24);
    expect(done.weekProgress[5]).toMatchObject({ count: 2, completed: true });
    expect(done.currentWeek).toBe(6);
    expect(done.currentWeekStartDate).toBe(on(28));
    expect(done.perfectWeeks).toBe(5);
    expect(isStreakBroken(done, NEXT_MONDAY)).toBe(false);
  });

  it('with two sessions done (1 and 3): completes the week, and Session 1 opens the next one on Monday', () => {
    const next = applySessionsPerWeek(threeAWeek([['mon', 21], ['fri', 23]]), 2, THURSDAY);
    expect(next.weekProgress[5]).toMatchObject({ count: 2, completed: true });
    expect(next.currentWeek).toBe(6);
    expect(next.currentWeekStartDate).toBe(on(28));
    expect(next.perfectWeeks).toBe(5);
    expect(chips(next, 5, THURSDAY)).toEqual(['1:mon done', '2:fri done']);

    expect(resolveSession(next, { now: THURSDAY }).isRestDay).toBe(true);
    expect(resolveSession(next, { now: NEXT_MONDAY })).toMatchObject({ dayKey: 'mon', title: 'PUSH', isRestDay: false });
    expect(isStreakBroken(next, NEXT_MONDAY)).toBe(false);
  });

  it('with only Session 3 done: one more session completes the week', () => {
    const next = applySessionsPerWeek(threeAWeek([['fri', 21]]), 2, THURSDAY);
    expect(next.currentWeek).toBe(5);
    expect(resolveSession(next, { now: THURSDAY }).dayKey).toBe('mon');

    const done = finish(next, 'mon', 24);
    expect(done.weekProgress[5]).toMatchObject({ count: 2, completed: true });
    expect(done.currentWeek).toBe(6);
  });

  it('counts a skip of a session that stays, but not as a perfect week', () => {
    const next = applySessionsPerWeek(threeAWeek([['mon', 21]], { skippedDays: ['wed'] }), 2, THURSDAY);
    expect(next.weekProgress[5].completed).toBe(true);
    expect(next.currentWeek).toBe(6);
    expect(next.perfectWeeks).toBe(4);
  });

  it('ignores a skip of the session that is hidden', () => {
    const next = applySessionsPerWeek(threeAWeek([['mon', 21]], { skippedDays: ['fri'] }), 2, THURSDAY);
    expect(next.currentWeek).toBe(5);
    expect(next.weekProgress[5]).toMatchObject({ completed: false, skippedDays: [] });
    expect(chips(next, 5, THURSDAY)).toEqual(['1:mon done', '2:wed next']);
  });

  it('puts away the session finished today when the week closes', () => {
    const today = {
      ...threeAWeek([['mon', 21], ['fri', 24]]),
      todayExDone: ['squat'], todayExDetails: { squat: {} }, todaySessionFinished: true,
    };
    const next = applySessionsPerWeek(today, 2, THURSDAY);
    expect(next).toMatchObject({
      currentWeek: 6, todayExDone: [], todayExDetails: {}, todaySessionFinished: false, todayExDate: on(24),
    });
  });

  it('forgets a picked session only when its slot is gone', () => {
    const picked = dayKey => ({ ...threeAWeek(), chosenSession: { dayKey, week: 5, date: on(24) } });
    expect(applySessionsPerWeek(picked('fri'), 2, THURSDAY).chosenSession).toBeNull();
    expect(applySessionsPerWeek(picked('wed'), 2, THURSDAY).chosenSession.dayKey).toBe('wed');
  });
});

describe('back to 3 sessions a week', () => {
  it('returns the old Session 3 and leaves every number as it was', () => {
    const state = threeAWeek([['mon', 21]]);
    const back = applySessionsPerWeek(applySessionsPerWeek(state, 2, THURSDAY), 3, THURSDAY);
    expect(back.trainingDays).toEqual(['mon', 'wed', 'fri']);
    expect(['mon', 'wed', 'fri'].map(d => slotNumber(back, d))).toEqual([1, 2, 3]);
    expect(back.dayTemplates).toEqual(state.dayTemplates);
    expect(chips(back, 5, THURSDAY)).toEqual(['1:mon done', '2:wed next', '3:fri']);
  });

  it('prefers a day with a saved program over the default one', () => {
    const state = { ...threeAWeek(), sessionsPerWeek: 2, trainingDays: ['mon', 'wed'], dayTemplates: { mon: PUSH, wed: PULL, sat: LEGS } };
    expect(slotsForCount(state, 3)).toEqual(['mon', 'wed', 'sat']);
    expect(slotsForCount({ ...state, dayTemplates: { mon: PUSH, wed: PULL } }, 3)).toEqual(['mon', 'wed', 'fri']);
  });

  it('keeps the streak of a week that was planned with two sessions', () => {
    const lastWeek = record([]);
    const twoAWeek = {
      ...threeAWeek(),
      sessionsPerWeek: 2,
      trainingDays: ['mon', 'wed'],
      lastDate: 'Wed Sep 16 2026',
      weekProgress: {
        4: {
          ...lastWeek, count: 2, completed: true, completedDays: ['mon', 'wed'],
          sessions: [{ dayKey: 'mon', date: 'Mon Sep 14 2026' }, { dayKey: 'wed', date: 'Wed Sep 16 2026' }],
        },
      },
    };
    expect(isStreakBroken({ ...twoAWeek, sessionsPerWeek: 3 }, at(21))).toBe(true); // without the grace
    const next = applySessionsPerWeek(twoAWeek, 3, at(21));
    expect(next.streakGraceFrom).toBe(on(21));
    expect(isStreakBroken(next, at(21))).toBe(false);
  });
});

describe('adding a session that never existed', () => {
  it('puts it after the last one, as a copy of Session 1', () => {
    const next = applySessionsPerWeek(threeAWeek(), 4, THURSDAY);
    expect(next.trainingDays).toEqual(['mon', 'wed', 'fri', 'sat']);
    expect(next.dayTemplates.sat).toEqual(PUSH);
    // A real copy: editing Session 4 can't change Session 1.
    expect(next.dayTemplates.sat.exercises[0]).not.toBe(next.dayTemplates.mon.exercises[0]);
  });

  it('copies Session 1 rather than a leftover built-in split', () => {
    const state = { ...threeAWeek(), activeTemplates: [{ name: 'Stock', exercises: [{ id: 'plank' }] }] };
    expect(applySessionsPerWeek(state, 4, THURSDAY).dayTemplates.sat).toEqual(PUSH);
  });

  it('goes in before the last session only when no later day is left', () => {
    const state = { ...threeAWeek(), trainingDays: ['tue', 'thu', 'sat'], dayTemplates: { tue: PUSH, thu: PULL, sat: LEGS } };
    const next = applySessionsPerWeek(state, 4, THURSDAY);
    expect(sortedTrainingDays(next)).toEqual(['tue', 'thu', 'fri', 'sat']);
    expect(['tue', 'thu', 'sat'].map(d => templateForDay(next, d).title)).toEqual(['PUSH', 'PULL', 'LEGS']);
    expect(describeSessionsPerWeek(state, 4, THURSDAY)).toContain('Your old Session 3 becomes Session 4.');
  });
});

describe('a built-in split, which is looked up by position', () => {
  // Older accounts stored their days in the order they were picked.
  const split = {
    ...threeAWeek(),
    trainingDays: ['fri', 'mon', 'wed'],
    dayTemplates: null,
    activeTemplates: [
      { name: 'Legs', exercises: LEGS.exercises },
      { name: 'Push', exercises: PUSH.exercises },
      { name: 'Pull', exercises: PULL.exercises },
    ],
  };
  const titles = state => sortedTrainingDays(state).map(d => templateForDay(state, d).title);

  it('gives no session another one\'s program, down or back up', () => {
    expect(titles(split)).toEqual(['Push', 'Pull', 'Legs']);
    const two = applySessionsPerWeek(split, 2, THURSDAY);
    expect(titles(two)).toEqual(['Push', 'Pull']);
    expect(templateForDay(two, 'fri').title).toBe('Legs');
    expect(titles(applySessionsPerWeek(two, 3, THURSDAY))).toEqual(['Push', 'Pull', 'Legs']);
  });

  it('leaves a program with one list for every session alone', () => {
    const flat = { ...threeAWeek(), dayTemplates: null, activeExercises: PUSH.exercises };
    const two = applySessionsPerWeek(flat, 2, THURSDAY);
    expect(two.dayTemplates).toBeNull();
    expect(applySessionsPerWeek(two, 3, THURSDAY).trainingDays).toEqual(['mon', 'wed', 'fri']);
  });
});

describe('weeks before the change', () => {
  it('are not touched', () => {
    const state = threeAWeek([['mon', 21]]);
    const next = applySessionsPerWeek(state, 2, THURSDAY);
    expect(next.weekProgress[4]).toBe(state.weekProgress[4]);
    expect(next.perfectWeeks).toBe(state.perfectWeeks);
  });

  it('keep their three sessions on screen', () => {
    const next = applySessionsPerWeek(threeAWeek([['mon', 21]]), 2, THURSDAY);
    expect(chips(next, 4, THURSDAY)).toEqual(['1:mon done', '2:wed done', '3:fri done']);
  });

  it('are still judged by their own number', () => {
    const next = applySessionsPerWeek(threeAWeek([['mon', 21]]), 2, THURSDAY);
    expect(sessionsNeededIn(next, 4)).toBe(3);
    expect(sessionsNeededIn(next, 5)).toBe(2);
  });

  it('keep a session that is cleared or un-skipped, so it can be made up', () => {
    const next = applySessionsPerWeek(threeAWeek([['mon', 21]]), 2, THURSDAY);
    const reopened = {
      ...next,
      weekProgress: { ...next.weekProgress, 4: { count: 2, completed: false, completedDays: ['mon', 'wed'], sessions: [], skippedDays: [] } },
    };
    expect(chips(reopened, 4, THURSDAY)).toEqual(['1:mon done', '2:wed done', '3:fri missed']);
  });

  it('are not redrawn when the number goes up either', () => {
    const two = applySessionsPerWeek(threeAWeek([['mon', 21]]), 2, THURSDAY);
    const later = applySessionsPerWeek(finish(two, 'wed', 24), 3, NEXT_MONDAY);
    expect(weekSlots(later, 4)).toEqual(['mon', 'wed', 'fri']);
    expect(weekSlots(later, 5)).toEqual(['mon', 'wed']);
    expect([4, 5, 6].map(w => sessionsNeededIn(later, w))).toEqual([3, 2, 3]);
  });

  it('take the new number once their last session is reset', () => {
    // Week 5 is finished today, then the number changes, then today's session is reset.
    const finished = finish(threeAWeek([['mon', 21], ['wed', 22]]), 'fri', 24);
    const two = applySessionsPerWeek(finished, 2, THURSDAY);
    expect([4, 5].map(w => sessionsNeededIn(two, w))).toEqual([3, 3]);
    const reset = { ...two, planHistory: unfilePlan(two, 5) };
    expect([4, 5].map(w => sessionsNeededIn(reset, w))).toEqual([3, 2]);
  });

  it('go by the plan they had, not by a number tried out during this week', () => {
    let state = threeAWeek([['mon', 21]]);
    for (const n of [2, 4, 3]) state = applySessionsPerWeek(state, n, THURSDAY);
    expect(state.planHistory).toEqual([{ throughWeek: 4, sessionsPerWeek: 3, trainingDays: ['mon', 'wed', 'fri'] }]);
  });
});

describe('when nothing may change', () => {
  it('blocks the change while a session is in progress', () => {
    const busy = { ...threeAWeek([['mon', 21]]), todayExDone: ['dbrow'] };
    expect(sessionInProgress(busy)).toBe(true);
    expect(applySessionsPerWeek(busy, 2, THURSDAY)).toBe(busy);
    expect(sessionInProgress({ ...busy, todaySessionFinished: true })).toBe(false);
  });

  it('returns the same state for the same number, or for one that is no number of days', () => {
    const state = threeAWeek();
    for (const n of [3, 0, 8, 2.5, NaN, undefined]) expect(applySessionsPerWeek(state, n, THURSDAY)).toBe(state);
  });

  it('repairs a target and slots that disagree', () => {
    const state = { ...threeAWeek(), trainingDays: ['mon', 'thu'] };
    const next = applySessionsPerWeek(state, 2, THURSDAY);
    expect(next.sessionsPerWeek).toBe(2);
    expect(next.trainingDays).toEqual(['mon', 'thu']);
  });
});

describe('a program with another number of sessions', () => {
  it('brings the slots along with the target', () => {
    const four = withSessionCount({ ...threeAWeek([['mon', 21]]), dayTemplates: null }, 4, THURSDAY);
    expect(four.sessionsPerWeek).toBe(4);
    expect(four.trainingDays).toEqual(['mon', 'wed', 'fri', 'sat']);
    expect(four.assessment).toMatchObject({ trainingDays: four.trainingDays, daysPerWeek: 4 });
    const two = withSessionCount(four, 2, THURSDAY);
    expect(two.trainingDays).toEqual(['mon', 'wed']);
    expect(two.sessionsPerWeek).toBe(2);
  });

  it('does not close the week under a session in progress', () => {
    const busy = { ...threeAWeek([['mon', 21], ['wed', 22]]), todayExDone: ['squat'] };
    const next = withSessionCount(busy, 2, THURSDAY);
    expect(next).toMatchObject({ sessionsPerWeek: 2, currentWeek: 5, todayExDone: ['squat'] });
  });
});

describe('describeSessionsPerWeek', () => {
  it('says what is hidden, and that it is not deleted', () => {
    expect(describeSessionsPerWeek(threeAWeek(), 2, THURSDAY))
      .toBe('Session 3 will be hidden, not deleted. The new number counts from week 5 on.');
    const four = applySessionsPerWeek(threeAWeek(), 4, THURSDAY);
    expect(describeSessionsPerWeek(four, 2, THURSDAY)).toMatch(/^Sessions 3 and 4 will be hidden, not deleted\./);
  });

  it('says when the change completes the week', () => {
    expect(describeSessionsPerWeek(threeAWeek([['mon', 21], ['fri', 23]]), 2, THURSDAY))
      .toBe('Session 3 will be hidden, not deleted. That completes week 5, and week 6 starts on Monday.');
  });

  it('says whether an added session is an old one or a copy', () => {
    const two = applySessionsPerWeek(threeAWeek(), 2, THURSDAY);
    expect(describeSessionsPerWeek(two, 4, THURSDAY))
      .toBe('Session 3 will be back as you left it. Session 4 will start as a copy of Session 1. The new number counts from week 5 on.');
  });
});
