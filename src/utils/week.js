import { midnightOf, nextMonday, isDeloadWeek } from './gameLogic';
import { DAY_ORDER, trainedSlots as trainedDays, chosenSessionKey, sortedTrainingDays as currentSlots } from './session';

const DAY_MS = 864e5;

/**
 * The plan (sessions per week and their slots) a past week was trained under,
 * or null if that is still today's.
 */
function pastPlan(state, week) {
  if (week >= state.currentWeek) return null;
  return (state.planHistory || []).find(p => week <= p.throughWeek) || null;
}

/**
 * planHistory with the plan so far filed for the weeks behind us.
 *
 * Called when the number of sessions per week changes, so that earlier weeks
 * are never judged by the new one. Changing it again in the same week files
 * nothing new: the plans tried out in between were never trained.
 */
export function filePastPlan(state) {
  const lastWeek = state.currentWeek - 1;
  if (!(lastWeek > 0)) return [];
  const plan = pastPlan(state, lastWeek) || state;
  return [
    ...(state.planHistory || []).filter(p => p.throughWeek < lastWeek),
    { throughWeek: lastWeek, sessionsPerWeek: plan.sessionsPerWeek || 3, trainingDays: currentSlots(plan) },
  ];
}

/**
 * planHistory with nothing filed for `week` or later.
 *
 * Resetting the session that finished a week takes that week up again. From
 * then on today's number of sessions counts for it, not the one it was filed
 * with.
 */
export function unfilePlan(state, week) {
  const plans = (state.planHistory || []).map(p => ({ ...p, throughWeek: Math.min(p.throughWeek, week - 1) }));
  return plans.filter((p, i) => p.throughWeek > (plans[i - 1]?.throughWeek ?? 0));
}

/** How many sessions complete the given week. */
export function sessionsNeededIn(state, week) {
  return (pastPlan(state, week) || state).sessionsPerWeek || 3;
}

/**
 * The session slots a week is drawn with, in session order.
 *
 * A closed week keeps its own: the sessions it was trained in plus the ones
 * it was closed without. A past week that is still open doesn't know which
 * sessions are missing, so its plan fills those in.
 */
export function weekSlots(state, week, slotsToday = currentSlots(state)) {
  const wp = state.weekProgress?.[week];
  const plan = pastPlan(state, week);
  const planned = plan ? currentSlots(plan) : slotsToday;
  if (!wp || week >= state.currentWeek) return planned;

  const trained = trainedDays(wp);
  if (!trained && wp.count > 0) return planned; // old record: how many, not which ones
  const own = new Set([...(trained || []), ...(wp.skippedDays || [])]);
  if (!wp.completed || own.size === 0) planned.forEach(d => own.add(d));
  return DAY_ORDER.filter(d => own.has(d));
}

/**
 * Resolves each session slot of the viewed week to done / skipped / current.
 *
 * Sessions are not tied to weekdays: the user trains any day they like, as
 * long as the week's sessions are in by Sunday. So a slot is only "missed"
 * when the user said so, or once its week is behind us — never because a
 * particular weekday went by.
 *
 * `label` is the slot's position ("1", "2", …); `trainedOn` is the date the
 * slot was actually trained, when known.
 */
export function resolveWeekDays(state, viewingWeek, sortedTrainingDays, now = new Date()) {
  const slots = weekSlots(state, viewingWeek, sortedTrainingDays);
  const wp = state.weekProgress?.[viewingWeek] || { count: 0, sessions: [] };
  const isCurrentWeek = viewingWeek === state.currentWeek;
  const resolvedDays = trainedDays(wp);

  const startMs = state.currentWeekStartDate ? midnightOf(state.currentWeekStartDate) : NaN;
  const weekStarted = isNaN(startMs) || startMs <= midnightOf(now);

  const explicitlySkipped = new Set(wp.skippedDays || []);
  const weekIsPast = viewingWeek < state.currentWeek;

  const isDone = (dayKey, i) => (resolvedDays ? resolvedDays.includes(dayKey) : i < wp.count);

  // Cursor = the session picked for today if it's still open, else the next
  // slot still open this week. Mirrors resolveSession.
  const isOpen = (d, i) => !isDone(d, i) && !explicitlySkipped.has(d);
  const chosen = chosenSessionKey(state, now);
  const chosenIdx = chosen ? slots.indexOf(chosen) : -1;
  const currentDayId = (isCurrentWeek && !wp.completed && weekStarted)
    ? (chosenIdx >= 0 && isOpen(chosen, chosenIdx) ? chosen : slots.find(isOpen) ?? null)
    : null;

  return slots.map((dayKey, i) => {
    const done = isDone(dayKey, i);
    const session = (wp.sessions || []).find(s => s?.dayKey === dayKey && s.date);
    return {
      dayKey,
      label: String(i + 1),
      trainedOn: done && session ? session.date : null,
      done,
      skipped: !done && (explicitlySkipped.has(dayKey) || weekIsPast),
      markedSkipped: explicitlySkipped.has(dayKey),
      current: dayKey === currentDayId,
    };
  });
}

/**
 * Close the current week and move on to the next, if its sessions are in.
 *
 * One rule for finishing a session and for changing the number of sessions
 * per week, so a week that is done because the target went down ends the same
 * way as one that is trained to the end. The new week begins on the coming
 * Monday, never today: anchoring it to today made today's weekday look missed
 * tomorrow.
 *
 * With `countSkips`, sessions marked as skipped help close the week, but only
 * trained ones make it a perfect week. Returns the same object when the week
 * isn't done yet.
 */
export function completeWeekIfDone(state, { countSkips = false, now = new Date() } = {}) {
  const week = state.currentWeek;
  const wp = state.weekProgress?.[week];
  if (!wp || wp.completed) return state;

  const needed = sessionsNeededIn(state, week);
  const done = wp.count || 0;
  const trained = trainedDays(wp) || [];
  const skips = countSkips ? (wp.skippedDays || []).filter(d => !trained.includes(d)).length : 0;
  if (done + skips < needed) return state;

  const perfect = done >= needed;
  return {
    ...state,
    weekProgress: { ...state.weekProgress, [week]: { ...wp, completed: true } },
    currentWeek: week + 1,
    currentWeekStartDate: nextMonday(now),
    perfectWeeks: (state.perfectWeeks || 0) + (perfect ? 1 : 0),
    deloadDone: perfect && isDeloadWeek(week) ? true : state.deloadDone,
  };
}

/** Toast for a week that just closed. */
export function weekCompleteMessage(week) {
  return ((week - 1) % 12) + 1 === 12
    ? `CYCLE COMPLETE! Week ${week + 1} begins — keep lifting!`
    : `Week ${week} COMPLETE! → Week ${week + 1}`;
}

/** Offset of a day key from Monday: mon 0 … sun 6. */
const fromMonday = dayKey => (DAY_ORDER.indexOf(dayKey) + 6) % 7;

/**
 * The Monday on which the week starting at `startMs` is over.
 *
 * Program weeks run Monday to Sunday, so that is normally the Monday after
 * the start's calendar week. A week that started too late to fit its
 * sessions (e.g. a 3-session week anchored to a Saturday) gets the following
 * calendar week as well, rather than being closed short.
 */
function weekCloseDate(startMs, sortedTrainingDays) {
  const close = new Date(startMs);
  const startOffset = fromMonday(DAY_ORDER[close.getDay()]);
  close.setDate(close.getDate() - startOffset + 7);
  if (7 - startOffset < sortedTrainingDays.length) {
    close.setDate(close.getDate() + 7);
  }
  return close;
}

/**
 * Close the current program week once its calendar week is over.
 *
 * A week only advanced when enough sessions (or skips) were logged. Miss one
 * day and the week never closed: currentWeek and currentWeekStartDate stayed
 * put, so the following calendar week was still read against the old start
 * date — every training day in it resolved to a date already behind us and
 * rendered as ✗ before the user had a chance to train, and whatever they did
 * log landed in the old week.
 *
 * Now the untrained days of an elapsed week are recorded as skipped (no
 * session, XP or streak credited — the same honest close markDaySkipped
 * offers) and the program moves on by exactly one week, on Monday. The new
 * week starts on the Monday of the calendar week today falls in, so it lines
 * up with the real calendar even after a long absence, instead of burning
 * several program weeks the user never trained.
 */
export function closeElapsedWeek(state, sortedTrainingDays, now = new Date()) {
  const week = state.currentWeek;
  const wp = state.weekProgress?.[week];
  if (wp?.completed) return state;

  const startMs = state.currentWeekStartDate ? midnightOf(state.currentWeekStartDate) : NaN;
  if (isNaN(startMs)) return state;

  const close = weekCloseDate(startMs, sortedTrainingDays);
  const daysPastClose = Math.round((midnightOf(now) - close.getTime()) / DAY_MS);
  if (daysPastClose < 0) return state;

  // One skip per session still owed. A session trained before its slot was
  // hidden (3 a week down to 2) counts as one of the week's sessions too.
  const skipped = wp?.skippedDays || [];
  const settled = new Set([...(trainedDays(wp) || []), ...skipped]);
  const owed = Math.max(0, sortedTrainingDays.length - settled.size);
  const skippedDays = [
    ...new Set(skipped),
    ...sortedTrainingDays.filter(d => !settled.has(d)).slice(0, owed),
  ];

  const newStart = new Date(close);
  newStart.setDate(newStart.getDate() + Math.floor(daysPastClose / 7) * 7);

  return {
    ...state,
    weekProgress: {
      ...state.weekProgress,
      [week]: {
        count: 0, dates: [], sessions: [], completedDays: [],
        ...wp,
        skippedDays,
        completed: true,
        autoClosed: true,
      },
    },
    currentWeek: week + 1,
    currentWeekStartDate: newStart.toDateString(),
  };
}

/** Midnight of the Monday after the calendar week containing `ms`. */
function mondayAfter(ms) {
  const d = new Date(ms);
  d.setDate(d.getDate() - fromMonday(DAY_ORDER[d.getDay()]) + 7);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Latest day a week recorded a session on, as a midnight timestamp; NaN if none. */
function lastSessionMs(wp) {
  const times = [
    ...(wp?.dates || []),
    ...(wp?.sessions || []).map(s => s?.date),
  ].map(midnightOf).filter(t => !isNaN(t));
  return times.length ? Math.max(...times) : NaN;
}

/**
 * Keep the current week's start date consistent with the week before it.
 *
 * Several paths can move currentWeek without a trustworthy start date — a
 * cloud/local merge that picks the higher week, older app versions, the
 * week picker in Settings. Paired with a stale start, closeElapsedWeek then
 * judged a week that had not begun as long over and closed it empty: a user
 * who finished week 37 on Friday found week 38 marked all ✗ and themselves
 * on week 39 the same afternoon.
 *
 * Two repairs, both keyed on the last session of the week before:
 * - A week that closed itself with nothing in it, before its calendar week
 *   could possibly have ended, is reopened — the program steps back to it.
 * - A start date on or before that last session moves to the following
 *   Monday, which is where a week that finished on that day starts its
 *   successor.
 */
export function repairWeekAnchor(state, sortedTrainingDays, now = new Date()) {
  let next = state;
  const todayMs = midnightOf(now);

  // 1. Undo an empty week that auto-closed before it could have elapsed.
  const cw = next.currentWeek;
  const closed = next.weekProgress?.[cw - 1];
  const current = next.weekProgress?.[cw];
  if (closed?.autoClosed && !(closed.count > 0) && !(closed.sessions || []).length
      && !(current?.count > 0)) {
    const lastBefore = lastSessionMs(next.weekProgress?.[cw - 2]);
    if (!isNaN(lastBefore)) {
      const earliestStart = mondayAfter(lastBefore);
      const earliestClose = weekCloseDate(earliestStart.getTime(), sortedTrainingDays);
      if (todayMs < earliestClose.getTime()) {
        const weekProgress = { ...next.weekProgress };
        delete weekProgress[cw - 1];
        if (current && !(current.count > 0)) delete weekProgress[cw];
        next = {
          ...next,
          weekProgress,
          currentWeek: cw - 1,
          currentWeekStartDate: earliestStart.toDateString(),
        };
      }
    }
  }

  // 2. A start date can never precede the previous week's last session.
  // Left alone once the current week holds sessions of its own.
  const startMs = next.currentWeekStartDate ? midnightOf(next.currentWeekStartDate) : NaN;
  const lastPrev = lastSessionMs(next.weekProgress?.[next.currentWeek - 1]);
  const currentEmpty = !(next.weekProgress?.[next.currentWeek]?.count > 0);
  if (currentEmpty && !isNaN(startMs) && !isNaN(lastPrev) && startMs <= lastPrev) {
    next = { ...next, currentWeekStartDate: mondayAfter(lastPrev).toDateString() };
  }

  return next;
}

/**
 * The week the workout screen opens on.
 *
 * Finishing a week moves the program to the next one straight away, but that
 * week starts on the coming Monday. Opening on it showed an empty week with
 * the session just logged nowhere in sight, as if it had been lost. Until the
 * new week begins, open on the one just finished.
 */
export function defaultViewingWeek(state, now = new Date()) {
  const cw = state.currentWeek || 1;
  const startMs = state.currentWeekStartDate ? midnightOf(state.currentWeekStartDate) : NaN;
  if (cw > 1 && !isNaN(startMs) && startMs > midnightOf(now)
      && !(state.weekProgress?.[cw]?.count > 0)) {
    return cw - 1;
  }
  return cw;
}
