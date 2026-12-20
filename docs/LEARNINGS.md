# Learnings

Lessons from bugs we found and fixed, so the same mistakes don't come back. Newest first.

---

## 2026-12-20 (follow-up): Plyometrics and knee pain

Moderate knee pain now also swaps Box Jump → Step-up, Jump Squat → Glute Bridge and Burpees → Mountain Climbers. Jump Squat wasn't in the original ask but has the same landing impact.

Adding these turned up two more bugs:

| Bug | Root cause | Fix |
|-----|-----------|-----|
| Two Step-ups with the same id in one session | Lunge, DB lunge, sandbag lunge and box jump all swap to `stepup`. Logging (`todayExDetails[exId]`) is keyed by id, so the copies would collide. | `applySubstitutions` drops later duplicates by default |
| A 50 m sandbag lunge swapped for step-ups would be prescribed as 50 step-ups | The generator copies the model's sets/reps onto the substitute, even when the swap changes the logging type (metres → reps) | It keeps the model's prescription only when both are the same kind (reps / plank / distance). Otherwise the substitute's own catalog prescription is used (3 × 10). |

### Lessons

9. **Shared substitutes create duplicates.** When many rules map to one target, dedupe the result. Any list keyed by id must never hold the same id twice.
10. **Check how callers use a function's output before changing its length.** The generator lines substitution results up with the input by index (`original[j]`). Dropping an item inside `applySubstitutions` would have shifted every later exercise onto the wrong prescription. The fix was a `{ dedupe: false }` option for that caller, which dedupes later anyway.
11. **Carrying values across a swap is only safe when the units match.** "50" means metres on a sandbag lunge and reps on a step-up. The same check (plank and distance kind must match) now guards both the manual swap (`sameKind` in `useGameState`) and the generator (`sameLogKind`).
12. **Make tests fail loudly.** A test that wraps its check in `if (step)` passes when the thing it checks never appears. Assert that it exists first.

---

## 2026-12-20: Distance exercises (HYROX + cardio) review fixes

A code review of the HYROX/cardio feature (#102) found 8 bugs. All fixed, plus two extra places that had the same problem.

### What broke and why

| # | Bug | Root cause | Fix |
|---|-----|-----------|-----|
| 1 | Editing METRES / SET in the program editor snapped back | One input called `onChange` 3 times. `patchExercise` rebuilt the list from the render-time `exList` closure, so only the last call survived. Same bug hit the REST select (`restSec` + `rest`) and REPS MIN (`repMin` + `reps`). | `patchExercise` now uses a functional `setDrafts(prev => ...)` update |
| 2 | Knee/hip pain still allowed Sandbag Lunges and Burpee Broad Jumps | Safety rules listed exercise ids. New ids (`sandbaglunge`, `burpeebj`) were added to the catalog but not to the rules. | Added knee + hip rules: sandbag lunge → step-up, burpee broad jump → SkiErg. Running left in on purpose. |
| 3 | Stopwatch time lost when switching sets, ticking, completing or closing | The watch lived inside `DistanceSets` and only saved on its own ■ button | Watch moved up into `ExerciseModal` and is stamped into the set on every exit. Planks had the same bug and use the same watch now. |
| 4 | SkiErg/Row/Bike showed a kg column, "0kg" and RPE | Code used `!isBodyweight` to mean "carries a load", but ergs are `equipment: 'machine'` | New `isLoadedDistance()` (catalog `startKg > 0`). Used in the modal, editor card/form, coach catalog and prompts. |
| 5 | Sled weight could auto-increase without hitting the distance | Progression target used `repMax ?? reps`; an AI-saved sled push can carry `repMax: 12` next to `reps: 25`. Blank ticked sets also counted as hitting the target. | Distance target is always `reps`. AI and generator saves force `repMin = repMax = reps` (`normalizeDistanceTarget`). Blank ticked sets are flagged `metersAssumed` and don't count toward 2-for-2. |
| 6 | Coach saw distance work as "0 reps" | Coach prompt builders only formatted `repsPerSet` | `formatDistanceSets()` prints "1 km, 1 km in 4:00, 4:10" in the coach export, lift history and post-session analysis |
| 7 | Form prompt said "1000 reps × 2 sets" for RowErg | One call site missed when `formatTarget` was rolled out | Uses `formatTarget` and drops RPE/reps wording for distance work |
| 8 | Swapping squat → run gave "4 × 3 km" | Swap's `sameKind` only compared `isPlank` | `sameKind` also needs matching `isDistanceExercise` |

### Lessons

1. **Several `onChange` calls from one input means use functional state updates.** Any handler that patches more than one field must build from `prev`, not from a value captured at render. Better still, patch all the fields in one call.
2. **New catalog ids need a pass through every id-based rule list.** Safety substitutions, competency swaps and blocked ids are all keyed by id. When adding exercises, grep `exerciseSubstitutions.js` and ask "does this load the knees, hips, back, shoulders, wrists or neck?"
3. **Don't reuse a flag for a meaning it doesn't have.** `isBodyweight` means "no equipment", not "no load". A machine can carry no load (ergs) and a dumbbell exercise can be distance work (carries). Give the real question its own helper (`isLoadedDistance`).
4. **Timers must save on every way out**, not only on their stop button: switching, ticking, submitting, closing and unmounting. Keep the start time in a ref so you can compute elapsed time synchronously at any of those moments.
5. **One field, one meaning.** For distance work, `reps` holds metres. Leaving a reps-style `repMin/repMax` beside it lets other code read the wrong number. Normalize at every entry point (editor, AI coach save, generator).
6. **"Assumed" data isn't evidence.** Filling a blank set with the target is fine for the log, but progression decisions should only trust what the user actually entered.
7. **When a feature adds a new data shape, grep every consumer.** Distance sets added `metersPerSet`/`timePerSet`, but four prompt builders still read only `repsPerSet`. Search for the old field name and check each hit.
8. **A review finding is often one case of a pattern.** The METRES bug was also in REST and REPS MIN. The "0kg" erg label was also on the editor card and in three coach prompts. After fixing the reported line, look for the same pattern nearby.

### How it was verified

- `npm test`: 531 tests pass, including the new `src/utils/__tests__/distanceReviewFixes.test.js` (13 tests: safety rules, generator pool, load detection, target normalization, coach formatting).
- `npm run build`: passes.
- Browser checks (Playwright, Chromium) on the real `ProgramEditorTab` and `ExerciseModal` in a throwaway harness page (React StrictMode on): 16/16 pass, no page errors. Covered: editing metres sticks and saves reps/repMin/repMax together, rest saves both fields, ergs show no weight column but the sled still does, stopwatch time kept on set switch / tick / COMPLETE / close, blank metres flagged as assumed, plank timer switch keeps seconds. The login screen renders with no errors.

### Not covered / follow-ups

- The full signed-in app wasn't driven end to end: it needs Supabase credentials, which this environment doesn't have. Check it on a Vercel preview.
- `completeExercise` progression logic lives inside the `useGameState` hook and has no unit test. It was checked by reading the code and by logging sets through the modal, not by an automated test. It's worth pulling into a pure function in `utils/` so it can be tested.
- ~~Box Jumps and Burpees not blocked for knee pain~~: fixed in the follow-up below.
- Pain substitutes don't check equipment. A bodyweight-only user with moderate knee pain whose program somehow has burpee broad jumps would get SkiErg. This rarely matters because the generator already removes blocked ids from the pool.
