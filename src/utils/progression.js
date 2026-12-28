/** The prescribed sets that were ticked. Extra sets are left out on purpose. */
const prescribedDone = (sets) => sets.filter(s => s.done && !s.isExtra);

/**
 * The weight most of the ticked prescribed sets were done with; on a tie, the
 * heavier one. Null when no prescribed set was ticked.
 *
 * This becomes the default for next time. The heaviest set used to, so a single
 * PR attempt in an extra set raised the weight of every set after it.
 */
export function workingWeight(sets) {
  const timesUsed = new Map();
  for (const s of prescribedDone(sets)) {
    const kg = Number(s.weightKg) || 0;
    timesUsed.set(kg, (timesUsed.get(kg) || 0) + 1);
  }
  let working = null;
  for (const [kg, times] of timesUsed) {
    const most = timesUsed.get(working) || 0;
    if (times > most || (times === most && kg > working)) working = kg;
  }
  return working;
}
