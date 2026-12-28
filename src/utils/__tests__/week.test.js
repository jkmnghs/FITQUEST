import { describe, it, expect } from 'vitest';
import {
  closeElapsedWeek, resolveWeekDays, repairWeekAnchor, defaultViewingWeek,
  completeWeekIfDone, weekCompleteMessage, weekSlots, sessionsNeededIn, filePastPlan, unfilePlan,
} from '../week';

const DAYS = ['mon', 'wed', 'fri'];
// Monday 2026-09-21 .. Sunday 2026-09-27; next Monday 2026-09-28.
const at = (y, m, d) => new Date(y, m - 1, d, 10, 0, 0);

function stuckWeek() {
  return {
    currentWeek: 3,
    sessionsPerWeek: 3,
    currentWeekStartDate: at(2026, 9, 21).toDateString(),
    weekProgress: {
      3: {
        count: 2, completed: false, completedDays: ['mon', 'fri'],
        sessions: [{ dayKey: 'mon', date: 'x' }, { dayKey: 'fri', date: 'x' }],
      },
    },
  };
}

describe('closeElapsedWeek', () => {
  it('leaves a week alone while its seven days are still running', () => {
    const s = stuckWeek();
    expect(closeElapsedWeek(s, DAYS, at(2026, 9, 27))).toBe(s);
  });

  it('closes a week with a missed day once it has elapsed', () => {
    const next = closeElapsedWeek(stuckWeek(), DAYS, at(2026, 9, 28));
    expect(next.currentWeek).toBe(4);
    expect(next.currentWeekStartDate).toBe(at(2026, 9, 28).toDateString());
    expect(next.weekProgress[3]).toMatchObject({
      completed: true, autoClosed: true, skippedDays: ['wed'], count: 2,
    });
  });

  it('does not show the new week as missed', () => {
    const next = closeElapsedWeek(stuckWeek(), DAYS, at(2026, 9, 28));
    const days = resolveWeekDays(next, 4, DAYS, at(2026, 9, 28));
    expect(days.every(d => !d.skipped)).toBe(true);
    expect(days.find(d => d.current)?.dayKey).toBe('mon');
  });

  it('anchors to the current calendar window after a long absence, advancing one week', () => {
    const next = closeElapsedWeek(stuckWeek(), DAYS, at(2026, 10, 14)); // Wed, 3 weeks later
    expect(next.currentWeek).toBe(4);
    expect(next.currentWeekStartDate).toBe(at(2026, 10, 12).toDateString());
    // Training days are flexible: Monday going by doesn't make session 1 missed.
    const days = resolveWeekDays(next, 4, DAYS, at(2026, 10, 14));
    expect(days.map(d => d.skipped)).toEqual([false, false, false]);
    expect(days.find(d => d.current)?.dayKey).toBe('mon');
  });

  it('rolls over on Monday even when the week started mid-week', () => {
    // Previous week finished early and anchored this one to a Tuesday.
    const s = { ...stuckWeek(), currentWeek: 36, weekProgress: {}, currentWeekStartDate: at(2026, 9, 22).toDateString() };
    expect(closeElapsedWeek(s, DAYS, at(2026, 9, 27))).toBe(s);
    const next = closeElapsedWeek(s, DAYS, at(2026, 9, 28));
    expect(next.currentWeek).toBe(37);
    expect(next.currentWeekStartDate).toBe(at(2026, 9, 28).toDateString());
  });

  it('gives a week anchored after its last training day the following calendar week', () => {
    const s = { ...stuckWeek(), weekProgress: {}, currentWeekStartDate: at(2026, 9, 26).toDateString() }; // Saturday
    expect(closeElapsedWeek(s, DAYS, at(2026, 9, 28))).toBe(s);
    const next = closeElapsedWeek(s, DAYS, at(2026, 10, 5));
    expect(next.currentWeek).toBe(4);
    expect(next.currentWeekStartDate).toBe(at(2026, 10, 5).toDateString());
  });

  it('skips every training day of an untouched week', () => {
    const s = { ...stuckWeek(), weekProgress: {} };
    const next = closeElapsedWeek(s, DAYS, at(2026, 9, 28));
    expect(next.weekProgress[3]).toMatchObject({ completed: true, count: 0, skippedDays: DAYS });
  });

  it('marks one session per session still owed after going from 3 to 2 a week', () => {
    // Only the now hidden Session 3 was trained: 1 of 2, so one is missing, not two.
    const s = stuckWeek();
    s.weekProgress[3] = { count: 1, completed: false, completedDays: ['fri'], sessions: [{ dayKey: 'fri', date: 'x' }] };
    const next = closeElapsedWeek({ ...s, sessionsPerWeek: 2 }, ['mon', 'wed'], at(2026, 9, 28));
    expect(next.weekProgress[3].skippedDays).toEqual(['mon']);
  });

  it('ignores completed weeks and missing start dates', () => {
    const done = stuckWeek();
    done.weekProgress[3].completed = true;
    expect(closeElapsedWeek(done, DAYS, at(2026, 10, 30))).toBe(done);
    const noStart = { ...stuckWeek(), currentWeekStartDate: null };
    expect(closeElapsedWeek(noStart, DAYS, at(2026, 10, 30))).toBe(noStart);
  });
});

describe('resolveWeekDays', () => {
  const week = (sessions, extra = {}) => ({
    currentWeek: 3,
    sessionsPerWeek: 3,
    currentWeekStartDate: at(2026, 9, 21).toDateString(),
    weekProgress: {
      3: { count: sessions.length, completed: false, completedDays: sessions.map(s => s.dayKey), sessions, ...extra },
    },
  });

  it('does not mark a slot missed just because its weekday went by', () => {
    // Thursday, nothing trained yet: all three sessions are still on.
    const days = resolveWeekDays(week([]), 3, DAYS, at(2026, 9, 24));
    expect(days.map(d => d.skipped)).toEqual([false, false, false]);
    expect(days.find(d => d.current)?.dayKey).toBe('mon');
    expect(days.map(d => d.label)).toEqual(['1', '2', '3']);
  });

  it('moves the cursor to the next open slot and records when a slot was trained', () => {
    const tue = at(2026, 9, 22).toDateString();
    const days = resolveWeekDays(week([{ dayKey: 'mon', date: tue }]), 3, DAYS, at(2026, 9, 24));
    expect(days[0]).toMatchObject({ done: true, trainedOn: tue });
    expect(days.find(d => d.current)?.dayKey).toBe('wed');
  });

  it('moves the cursor to the session picked for today', () => {
    const s = { ...week([]), chosenSession: { dayKey: 'fri', week: 3, date: at(2026, 9, 24).toDateString() } };
    const days = resolveWeekDays(s, 3, DAYS, at(2026, 9, 24));
    expect(days.find(d => d.current)?.dayKey).toBe('fri');
    expect(days.find(d => d.dayKey === 'wed')).toMatchObject({ current: false, skipped: false });
  });

  it('marks untrained slots missed once the week is behind us', () => {
    const s = { ...week([]), currentWeek: 4 };
    const days = resolveWeekDays(s, 3, DAYS, at(2026, 9, 30));
    expect(days.every(d => d.skipped)).toBe(true);
  });

  it('draws a closed week from its own sessions, not from today\'s slots', () => {
    const s = {
      ...week([{ dayKey: 'mon', date: 'x' }, { dayKey: 'fri', date: 'x' }], { completed: true, skippedDays: ['wed'] }),
      currentWeek: 4,
    };
    for (const today of [['mon', 'wed'], ['mon', 'tue', 'thu', 'fri']]) {
      const days = resolveWeekDays(s, 3, today, at(2026, 9, 30));
      expect(days.map(d => [d.label, d.dayKey, d.done])).toEqual([['1', 'mon', true], ['2', 'wed', false], ['3', 'fri', true]]);
    }
  });

  it('draws a week that was closed without any session from its skips', () => {
    const s = { currentWeek: 4, weekProgress: { 3: { count: 0, sessions: [], completed: true, autoClosed: true, skippedDays: DAYS } } };
    expect(resolveWeekDays(s, 3, ['mon', 'wed'], at(2026, 9, 30)).map(d => d.skipped)).toEqual([true, true, true]);
  });

  it('draws a week that only stored a count from the plan of that time', () => {
    const s = {
      currentWeek: 4, trainingDays: ['mon', 'wed'], sessionsPerWeek: 2,
      weekProgress: { 2: { count: 3, completed: true } },
      planHistory: [{ throughWeek: 3, sessionsPerWeek: 3, trainingDays: DAYS }],
    };
    expect(resolveWeekDays(s, 2, ['mon', 'wed'], at(2026, 9, 30)).map(d => d.done)).toEqual([true, true, true]);
  });
});

describe('planHistory', () => {
  const s = {
    currentWeek: 20, sessionsPerWeek: 4, trainingDays: ['mon', 'tue', 'thu', 'fri'],
    planHistory: [
      { throughWeek: 9, sessionsPerWeek: 3, trainingDays: DAYS },
      { throughWeek: 14, sessionsPerWeek: 2, trainingDays: ['mon', 'wed'] },
    ],
  };

  it('gives every week the number it was trained under', () => {
    expect([1, 9, 10, 14, 15, 20].map(w => sessionsNeededIn(s, w))).toEqual([3, 3, 2, 2, 4, 4]);
    expect(weekSlots(s, 9)).toEqual(DAYS);
    expect(weekSlots(s, 10)).toEqual(['mon', 'wed']);
    expect(weekSlots(s, 20)).toEqual(['mon', 'tue', 'thu', 'fri']);
  });

  it('files the plan so far for the weeks behind us, once per week', () => {
    const week15 = { ...s, currentWeek: 15 };
    expect(filePastPlan(week15)).toEqual(s.planHistory); // changed again within week 15
    expect(filePastPlan(s).at(-1)).toEqual({ throughWeek: 19, sessionsPerWeek: 4, trainingDays: ['mon', 'tue', 'thu', 'fri'] });
    expect(filePastPlan({ currentWeek: 1, sessionsPerWeek: 3 })).toEqual([]);
  });

  it('drops weeks that were moved back to in Settings', () => {
    expect(filePastPlan({ ...s, currentWeek: 6 })).toEqual([{ throughWeek: 5, sessionsPerWeek: 3, trainingDays: DAYS }]);
  });

  it('lets go of a week that is taken up again', () => {
    const [three, two] = s.planHistory;
    expect(unfilePlan(s, 14)).toEqual([three, { ...two, throughWeek: 13 }]);
    expect(unfilePlan(s, 10)).toEqual([three]); // the plan in between covers no week any more
    expect(unfilePlan({ planHistory: [{ ...two, throughWeek: 1 }] }, 1)).toEqual([]);
  });

  it('stays as it is when the session belongs to a later week', () => {
    expect(unfilePlan(s, 20)).toEqual(s.planHistory);
    expect(unfilePlan({ currentWeek: 5 }, 5)).toEqual([]);
  });

  it('is not needed as long as the number never changed', () => {
    expect(sessionsNeededIn({ currentWeek: 5, sessionsPerWeek: 4 }, 2)).toBe(4);
    expect(sessionsNeededIn({ currentWeek: 5 }, 2)).toBe(3);
  });
});

describe('completeWeekIfDone', () => {
  const wednesday = at(2026, 9, 23);
  const state = (count, extra = {}, week = 3) => ({
    currentWeek: week, sessionsPerWeek: 2, currentWeekStartDate: at(2026, 9, 21).toDateString(),
    perfectWeeks: 1, deloadDone: false,
    weekProgress: { [week]: { count, completed: false, completedDays: DAYS.slice(0, count), sessions: [], ...extra } },
  });

  it('closes the week, credits it and starts the next one on Monday', () => {
    expect(completeWeekIfDone(state(2), { now: wednesday })).toMatchObject({
      currentWeek: 4, currentWeekStartDate: at(2026, 9, 28).toDateString(), perfectWeeks: 2, deloadDone: false,
      weekProgress: { 3: { count: 2, completed: true } },
    });
  });

  it('leaves a week alone that isn\'t done, is closed already or has no record', () => {
    for (const s of [state(1), state(2, { completed: true }), { currentWeek: 3, weekProgress: {} }]) {
      expect(completeWeekIfDone(s, { now: wednesday })).toBe(s);
    }
  });

  it('counts skips only when asked to, once each, and never as a perfect week', () => {
    const s = state(1, { skippedDays: ['wed'] });
    expect(completeWeekIfDone(s, { now: wednesday })).toBe(s);
    expect(completeWeekIfDone(s, { countSkips: true, now: wednesday })).toMatchObject({ currentWeek: 4, perfectWeeks: 1 });
    const trainedAfterAll = state(1, { skippedDays: ['mon'] });
    expect(completeWeekIfDone(trainedAfterAll, { countSkips: true, now: wednesday })).toBe(trainedAfterAll);
  });

  it('records a finished deload week', () => {
    expect(completeWeekIfDone(state(2, {}, 4), { now: wednesday }).deloadDone).toBe(true);
  });

  it('has a message for a normal week and for the end of a cycle', () => {
    expect(weekCompleteMessage(5)).toBe('Week 5 COMPLETE! → Week 6');
    expect(weekCompleteMessage(24)).toBe('CYCLE COMPLETE! Week 25 begins — keep lifting!');
  });
});

describe('repairWeekAnchor', () => {
  // The reported account, Friday 2026-10-02: week 37 finished today, week 38
  // closed itself empty the same afternoon, the program sat on week 39.
  const reported = () => ({
    currentWeek: 39,
    currentWeekStartDate: 'Fri Oct 02 2026',
    weekProgress: {
      37: {
        count: 3, completed: true, completedDays: ['mon', 'wed', 'fri'],
        dates: ['Mon Sep 28 2026', '2026-09-30', 'Fri Oct 02 2026'],
        sessions: [
          { date: 'Mon Sep 28 2026', dayKey: 'mon' },
          { date: '2026-09-30', dayKey: 'wed' },
          { date: 'Fri Oct 02 2026', dayKey: 'fri' },
        ],
      },
      38: { count: 0, sessions: [], completed: true, autoClosed: true, skippedDays: ['mon', 'wed', 'fri'] },
    },
  });

  it('reopens a week that closed itself before it could have begun', () => {
    const fixed = repairWeekAnchor(reported(), DAYS, at(2026, 10, 2));
    expect(fixed.currentWeek).toBe(38);
    expect(fixed.currentWeekStartDate).toBe(at(2026, 10, 5).toDateString());
    expect(fixed.weekProgress[38]).toBeUndefined();
    expect(fixed.weekProgress[37].count).toBe(3);
  });

  it('does not close the repaired week again on the same day', () => {
    const fixed = repairWeekAnchor(reported(), DAYS, at(2026, 10, 2));
    expect(closeElapsedWeek(fixed, DAYS, at(2026, 10, 2))).toBe(fixed);
  });

  it('leaves a legitimately elapsed empty week closed', () => {
    // Week 38 really ran Oct 5–11 with nothing logged; on Oct 12 it stays closed.
    const s = reported();
    s.currentWeekStartDate = 'Mon Oct 12 2026';
    expect(repairWeekAnchor(s, DAYS, at(2026, 10, 12)).currentWeek).toBe(39);
  });

  it('moves a start date that precedes the previous week\'s last session', () => {
    const s = { ...reported(), currentWeek: 38, currentWeekStartDate: 'Mon Sep 21 2026' };
    delete s.weekProgress[38];
    const fixed = repairWeekAnchor(s, DAYS, at(2026, 10, 2));
    expect(fixed.currentWeekStartDate).toBe(at(2026, 10, 5).toDateString());
  });

  it('leaves the start alone once the current week has sessions', () => {
    const s = { ...reported(), currentWeek: 38, currentWeekStartDate: 'Mon Sep 21 2026' };
    s.weekProgress = { ...s.weekProgress, 38: { count: 1, sessions: [{ date: 'Fri Oct 02 2026', dayKey: 'fri' }] } };
    expect(repairWeekAnchor(s, DAYS, at(2026, 10, 2)).currentWeekStartDate).toBe('Mon Sep 21 2026');
  });
});

describe('defaultViewingWeek', () => {
  it('opens on the week just finished until the next one begins', () => {
    const s = { currentWeek: 38, currentWeekStartDate: 'Mon Oct 05 2026', weekProgress: {} };
    expect(defaultViewingWeek(s, at(2026, 10, 2))).toBe(37);
    expect(defaultViewingWeek(s, at(2026, 10, 5))).toBe(38);
  });

  it('opens on the current week when it is under way', () => {
    const s = { currentWeek: 38, currentWeekStartDate: 'Mon Sep 28 2026', weekProgress: {} };
    expect(defaultViewingWeek(s, at(2026, 10, 2))).toBe(38);
  });
});
