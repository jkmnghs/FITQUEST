import { DAY_ORDER, sortedTrainingDays, templateForDay, exercisesForDay, defaultSlotsFor } from './session';
import { completeWeekIfDone, filePastPlan } from './week';

/** The choices in onboarding and in Settings. */
export const SESSIONS_PER_WEEK_OPTIONS = [2, 3, 4];

/** Today's session has been started and isn't finished yet. */
export function sessionInProgress(state) {
  return (state?.todayExDone || []).length > 0 && !state.todaySessionFinished;
}

const hasTemplate = (dayTemplates, day) => dayTemplates?.[day]?.exercises?.length > 0;

/**
 * The session slots for `n` sessions a week, starting from the current ones.
 *
 * Going down keeps the first n, so every session that stays keeps its number
 * and its program. Going up adds slots after the last one: first those that
 * still have a saved program (a session hidden earlier), then the defaults
 * for n, then any later day. Only when the week has no later day left does a
 * new slot go in before the last one.
 */
export function slotsForCount(state, n) {
  const slots = sortedTrainingDays(state).slice(0, n);
  const defaults = defaultSlotsFor(n);
  while (slots.length < n) {
    const last = Math.max(...slots.map(d => DAY_ORDER.indexOf(d)));
    const free = DAY_ORDER.filter(d => !slots.includes(d));
    const later = free.filter(d => DAY_ORDER.indexOf(d) > last);
    slots.push(
      later.find(d => hasTemplate(state.dayTemplates, d))
      || later.find(d => defaults.includes(d))
      || later[0]
      || free[free.length - 1]
    );
  }
  return slots;
}

/**
 * Save what every session trains now under its own day.
 *
 * A built-in split is looked up by a day's position in trainingDays, so
 * hiding or adding a slot would hand its sessions to other slots. With an
 * entry of its own in dayTemplates a session can be hidden and come back
 * exactly as it was. A program with one list for all sessions needs none.
 */
function saveSessionTemplates(state) {
  const slots = sortedTrainingDays(state);
  if (!slots.some(d => templateForDay(state, d))) return state;
  const missing = slots.filter(d => !hasTemplate(state.dayTemplates, d));
  if (!missing.length) return state;
  return {
    ...state,
    dayTemplates: {
      ...state.dayTemplates,
      ...Object.fromEntries(missing.map(d => [d, {
        ...state.dayTemplates?.[d],
        title: templateForDay(state, d)?.title || state.dayTemplates?.[d]?.title || '',
        exercises: exercisesForDay(state, d),
      }])),
    },
  };
}

/**
 * Move to `n` sessions a week, keeping the target and the slots equal.
 *
 * The new number counts from the current week on. Skips of a slot that is
 * gone no longer count, but a session trained in it does. If that leaves
 * nothing to do, the week is completed the way finishSession completes it.
 * Earlier weeks keep their own plan (see filePastPlan).
 *
 * Shared by the setting and by a program change. Returns the same object
 * when the count already matches.
 */
export function withSessionCount(state, n, now = new Date()) {
  const before = sortedTrainingDays(state);
  if (state.sessionsPerWeek === n && before.length === n) return state;

  const trainingDays = slotsForCount(state, n);
  const kept = d => trainingDays.includes(d);
  const week = state.currentWeek;
  const wp = state.weekProgress?.[week];

  const next = {
    ...state,
    sessionsPerWeek: n,
    trainingDays,
    assessment: { ...state.assessment, trainingDays, daysPerWeek: n },
    // The streak looks back at last week, which was planned under the old target.
    streakGraceFrom: now.toDateString(),
    chosenSession: kept(state.chosenSession?.dayKey) ? state.chosenSession : null,
    planHistory: filePastPlan(state),
    weekProgress: wp?.skippedDays?.some(d => !kept(d))
      ? { ...state.weekProgress, [week]: { ...wp, skippedDays: wp.skippedDays.filter(kept) } }
      : state.weekProgress,
  };
  if (sessionInProgress(next)) return next;

  const completed = completeWeekIfDone(next, { countSkips: true, now });
  if (completed === next) return next;
  return {
    ...completed,
    todayExDone: [], todayExDetails: {},
    todaySessionFinished: false,
    sessionStartTime: null, todayExDate: now.toDateString(),
  };
}

/**
 * The "Sessions per week" setting. Not allowed while a session is in
 * progress; the same object comes back then, and when nothing changes.
 *
 * Hidden sessions stay in dayTemplates. A new slot without a program of its
 * own starts as a copy of Session 1.
 */
export function applySessionsPerWeek(state, n, now = new Date()) {
  if (!Number.isInteger(n) || n < 1 || n > 7 || sessionInProgress(state)) return state;
  const saved = saveSessionTemplates(state);
  const next = withSessionCount(saved, n, now);
  if (next === saved) return state;

  const first = next.dayTemplates?.[sortedTrainingDays(state)[0]];
  const empty = next.trainingDays.filter(d => !hasTemplate(next.dayTemplates, d));
  if (!first?.exercises?.length || !empty.length) return next;
  return {
    ...next,
    dayTemplates: {
      ...next.dayTemplates,
      ...Object.fromEntries(empty.map(d => [d, { ...first, exercises: first.exercises.map(ex => ({ ...ex })) }])),
    },
  };
}

const sessionNames = numbers => (numbers.length === 1
  ? `Session ${numbers[0]}`
  : `Sessions ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`);

/** What changing to `n` sessions will do, in words for the confirm dialog. */
export function describeSessionsPerWeek(state, n, now = new Date()) {
  const before = sortedTrainingDays(state);
  const next = applySessionsPerWeek(state, n, now);
  const after = sortedTrainingDays(next);

  const added = after.filter(d => !before.includes(d));
  const isBack = d => hasTemplate(state.dayTemplates, d);
  const hidden = before.filter(d => !after.includes(d)).map(d => before.indexOf(d) + 1);
  const back = added.filter(isBack).map(d => after.indexOf(d) + 1);
  const fresh = added.filter(d => !isBack(d)).map(d => after.indexOf(d) + 1);
  const moved = before.filter(d => after.includes(d) && after.indexOf(d) !== before.indexOf(d));

  const week = state.currentWeek;
  return [
    hidden.length && `${sessionNames(hidden)} will be hidden, not deleted.`,
    back.length && `${sessionNames(back)} will be back as you left ${back.length > 1 ? 'them' : 'it'}.`,
    fresh.length && `${sessionNames(fresh)} will start as ${fresh.length > 1 ? 'copies' : 'a copy'} of Session 1.`,
    ...moved.map(d => `Your old Session ${before.indexOf(d) + 1} becomes Session ${after.indexOf(d) + 1}.`),
    next.currentWeek > week
      ? `That completes week ${week}, and week ${week + 1} starts on Monday.`
      : `The new number counts from week ${week} on.`,
  ].filter(Boolean).join(' ');
}
