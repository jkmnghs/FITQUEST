/**
 * What a logged exercise means for the next time: the default weight, the
 * record, and the badge on its card. All of it goes by the sets of one session:
 * { weightKg, reps, rpe, done, isExtra }.
 */

/** On an assisted exercise the kg is help, so a lower number is the harder one. */
export function isAssisted(ex) {
  return /\bassisted\b/i.test(ex?.name ?? '');
}

/** Whether `kg` is harder than `other` on this exercise. */
export function isHarder(kg, other, ex) {
  return isAssisted(ex) ? kg < other : kg > other;
}

const load = (s) => Number(s.weightKg) || 0;

/** The prescribed sets that were ticked. Extra sets are left out on purpose. */
const prescribedDone = (sets) => sets.filter(s => s.done && !s.isExtra);

/**
 * The weight most of the ticked prescribed sets were done with; on a tie, the
 * heavier (harder) one. Null when no prescribed set was ticked.
 *
 * This becomes the default for next time. The heaviest set used to, so a single
 * PR attempt in an extra set raised the weight of every set after it.
 */
export function workingWeight(sets, ex) {
  const timesUsed = new Map();
  for (const s of prescribedDone(sets)) {
    timesUsed.set(load(s), (timesUsed.get(load(s)) || 0) + 1);
  }
  let working = null;
  for (const [kg, times] of timesUsed) {
    const most = timesUsed.get(working) || 0;
    if (times > most || (times === most && isHarder(kg, working, ex))) working = kg;
  }
  return working;
}

/** The hardest weight of all ticked sets, extra sets included. 0 without a load. */
export function recordWeight(sets, ex) {
  return sets
    .filter(s => s.done && load(s) > 0)
    .map(load)
    .reduce((best, kg) => (best === 0 || isHarder(kg, best, ex) ? kg : best), 0);
}

/**
 * What to do with the weight next time: 'increase', 'repeat' or 'deload'. Null
 * when a set has no reps to go by, as with planks and distance work.
 *
 * Only the ticked prescribed sets count. RPE can hold an increase back but never
 * causes one: every set starts at RPE 8, which used to read as "easy, add
 * weight" whatever the reps were.
 */
export function nextSuggestion(sets, ex) {
  const done = prescribedDone(sets);
  if (done.some(s => !(s.reps > 0))) return null;

  const repMin = ex?.repMin ?? ex?.reps;
  const repMax = ex?.repMax ?? ex?.reps;
  const working = workingWeight(sets, ex);

  const firstSet = done.find(s => load(s) === working);
  if (firstSet?.reps < repMin) return 'deload';

  const allDone = done.length > 0 && done.length === sets.filter(s => !s.isExtra).length;
  const topOfRange = done.every(s => load(s) === working && s.reps >= repMax);
  const nothingLeft = done.some(s => s.rpe >= 10);
  return allDone && topOfRange && !nothingLeft ? 'increase' : 'repeat';
}

const LABELS = { increase: '↑ ADD WEIGHT', repeat: '= SAME', deload: '↓ LIGHTER' };
const ASSISTED_LABELS = { ...LABELS, increase: '↓ LESS ASSIST', deload: '↑ MORE ASSIST' };

/** The badge text for a suggestion, or null when there is none. */
export function suggestionLabel(suggestion, ex) {
  return (isAssisted(ex) ? ASSISTED_LABELS : LABELS)[suggestion] ?? null;
}
