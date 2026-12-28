import { isDistanceExercise } from '../data/exerciseCatalog';

/** Planks log seconds and distance work logs metres; every other set needs reps. */
export function needsReps(ex) {
  return !ex?.isPlank && !isDistanceExercise(ex);
}

const isFilledIn = (ex, set) => !needsReps(ex) || parseFloat(set?.reps) > 0;

/**
 * Whether tapping the tick of a set may change it.
 *
 * The target reps in the box are only a placeholder, so a set ticked without
 * typing any was saved with 0 reps. Taking a tick back is always allowed.
 */
export function canToggleSet(ex, set) {
  return !!set?.done || isFilledIn(ex, set);
}

/** One edit of a set. A ticked set whose reps are cleared loses its tick. */
export function editSet(ex, set, field, value) {
  const next = { ...set, [field]: value };
  return { ...next, done: !!next.done && isFilledIn(ex, next) };
}
