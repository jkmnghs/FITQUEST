import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Lightbulb, Check, History, Trophy, Calculator, TrendingUp } from 'lucide-react';
import { FORM_TIPS } from '../data/gameData';
import { getSetsForWeek, getWeightForExercise, convertWeight, kgFromDisplay, isDeloadWeek, DEFAULT_SETS } from '../utils/gameLogic';
import { getLastPerformance, best1RM, platesPerSide } from '../utils/exerciseHistory';
import { EX_CATALOG_MAP, isDistanceExercise, isLoadedDistance, formatDistance, formatDuration, parseDuration } from '../data/exerciseCatalog';
import { canToggleSet, editSet } from '../utils/setLogging';
import { haptic } from '../utils/haptics';
import RestTimer from './RestTimer';

function makeDefaultSets(ex, count, weightKg) {
  const rows = Math.max(1, Number(count) || 0);
  const prescribed = Number(ex?.sets) > 0 ? Number(ex.sets) : DEFAULT_SETS;
  return Array.from({ length: rows }, (_, i) => ({
    idx: i, weightKg, reps: '', rpe: 8, time: '', meters: '', timeText: '', done: false,
    isExtra: i >= prescribed
  }));
}

/** Writes a stopwatch reading into one set: seconds for planks, m:ss for distance. */
function stampTime(list, setIdx, secs, isPlank) {
  return list.map((s, i) => {
    if (i !== setIdx) return s;
    return isPlank ? { ...s, time: Math.round(secs) } : { ...s, timeText: formatDuration(secs) };
  });
}

/**
 * "What did I do last time, and what's my best?" — the two numbers a lifter
 * checks before loading the bar. Both were already in state; neither was shown.
 */
function ReferenceStrip({ last, pr, unit, sessionBest1RM }) {
  const items = [];

  if (last?.metersPerSet?.length) {
    const t = last.timePerSet?.filter(x => x > 0) || [];
    items.push({
      key: 'last',
      Icon: History,
      color: 'var(--color-text-secondary)',
      label: 'Last time',
      value: `${last.maxWeight > 0 ? `${convertWeight(last.maxWeight, unit)}${unit} · ` : ''}${last.metersPerSet.map(formatDistance).join(', ')}${t.length ? ` in ${t.map(formatDuration).join(', ')}` : ''}`,
      sub: last.dateStr ? String(last.dateStr).split(',')[0] : null,
    });
  } else if (last?.repsPerSet?.length) {
    items.push({
      key: 'last',
      Icon: History,
      color: 'var(--color-text-secondary)',
      label: 'Last time',
      value: `${last.maxWeight > 0 ? `${convertWeight(last.maxWeight, unit)}${unit} × ` : ''}${last.repsPerSet.join(', ')}`,
      sub: last.dateStr ? String(last.dateStr).split(',')[0] : null,
    });
  }
  if (pr?.weight > 0) {
    items.push({
      key: 'pr',
      Icon: Trophy,
      color: 'var(--color-premium)',
      label: 'Personal best',
      value: `${convertWeight(pr.weight, unit)} ${unit}`,
      sub: pr.week ? `Week ${pr.week}` : null,
    });
  }
  if (sessionBest1RM) {
    items.push({
      key: 'e1rm',
      Icon: TrendingUp,
      color: 'var(--color-action)',
      label: 'Est. 1RM today',
      value: `${convertWeight(sessionBest1RM, unit)} ${unit}`,
      sub: 'Epley estimate',
    });
  }

  if (items.length === 0) return null;

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: `repeat(${Math.min(items.length, 3)}, minmax(0, 1fr))`,
      gap: 'var(--space-2)',
      marginBottom: 'var(--space-3)',
    }}>
      {items.map(({ key, Icon, color, label, value, sub }) => (
        <div key={key} style={{
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 'var(--radius-md)',
          padding: '9px 10px', minWidth: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
            <Icon size={11} color={color} />
            <span style={{
              fontSize: 11, fontWeight: 700, color: 'var(--color-text-tertiary)',
              textTransform: 'uppercase', letterSpacing: '0.05em',
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            }}>{label}</span>
          </div>
          <div style={{
            fontFamily: 'var(--font-display)', fontSize: 12, fontWeight: 700, color,
            lineHeight: 1.3, wordBreak: 'break-word',
          }}>{value}</div>
          {sub && (
            <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 2 }}>{sub}</div>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Plate breakdown for one side of the bar.
 *
 * Only shown for barbell lifts — for dumbbells and machines the number on the
 * card is already the number you set, so a plate list would be noise.
 */
function PlateCalculator({ targetKg, unit }) {
  const [barKg, setBarKg] = useState(20);
  const result = platesPerSide(targetKg, barKg);

  const barOptions = [
    { kg: 20, label: unit === 'lbs' ? '45 lb' : '20 kg' },
    { kg: 15, label: unit === 'lbs' ? '35 lb' : '15 kg' },
    { kg: 10, label: unit === 'lbs' ? '22 lb' : '10 kg' },
  ];

  return (
    <div style={{
      background: 'rgba(255,255,255,0.03)',
      border: '1px solid var(--color-border-subtle)',
      borderRadius: 'var(--radius-md)',
      padding: 'var(--space-3)',
      marginBottom: 'var(--space-3)',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 'var(--space-2)',
        marginBottom: 'var(--space-3)', flexWrap: 'wrap',
      }}>
        <span style={{
          flex: 1, fontSize: 11, fontWeight: 700, color: 'var(--color-text-tertiary)',
          textTransform: 'uppercase', letterSpacing: '0.05em',
        }}>Per side · {convertWeight(targetKg, unit)} {unit} total</span>
        <div style={{ display: 'flex', gap: 4 }}>
          {barOptions.map(({ kg, label }) => (
            <button
              key={kg}
              onClick={() => setBarKg(kg)}
              style={{
                padding: '4px 9px', borderRadius: 'var(--radius-sm)',
                border: `1px solid ${barKg === kg ? 'rgba(0,229,255,0.35)' : 'var(--color-border-medium)'}`,
                background: barKg === kg ? 'var(--color-action-muted)' : 'transparent',
                color: barKg === kg ? 'var(--color-action)' : 'var(--color-text-tertiary)',
                fontSize: 10, fontWeight: 700,
              }}
            >{label}</button>
          ))}
        </div>
      </div>

      {!result ? (
        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-tertiary)' }}>
          Target is lighter than the bar — use the bar alone or pick a lighter one.
        </div>
      ) : result.plates.length === 0 ? (
        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
          Empty bar.
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {result.plates.map(({ kg, count }) => (
              <span key={kg} style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                padding: '5px 10px', borderRadius: 'var(--radius-sm)',
                background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.18)',
                fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 700,
                color: 'var(--color-action)',
              }}>
                {count}× <span style={{ color: 'var(--color-text-primary)' }}>{kg}kg</span>
              </span>
            ))}
          </div>
          {result.remainderKg > 0 && (
            <div style={{ fontSize: 10, color: 'var(--color-warning)', marginTop: 8 }}>
              {result.remainderKg} kg per side can't be made with standard plates — round to the nearest achievable load.
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function ExerciseModal({ state, exId, exercises, week, unit, liftWeights, todayExDone, todayExDetails, savedSets, onSetsChange, onClose, onComplete }) {
  const ex = (exercises || []).find(e => e.id === exId);
  const baseSets = getSetsForWeek(ex, week);
  const baseWeightKg = getWeightForExercise(ex, week, liftWeights);
  const displayWt = convertWeight(baseWeightKg, unit);

  const alreadyDone = todayExDone.includes(exId);
  const det = todayExDetails[exId];
  // Single source of truth for deload weeks. This was hardcoded to `week === 9`
  // while gameLogic uses 4/8/12, so the card and the modal disagreed about RPE
  // targets and set counts on every actual deload week.
  const isDeload = isDeloadWeek(week);
  const formTips = FORM_TIPS[exId] || [];

  const [sets, setSets] = useState(() => savedSets || makeDefaultSets(ex, baseSets, displayWt));
  const [timer, setTimer] = useState(null);
  const [tipIdx, setTipIdx] = useState(0);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showPlates, setShowPlates] = useState(false);
  const [refusedSet, setRefusedSet] = useState(null); // tapped to tick without any reps
  const repsBoxes = useRef([]);

  // One stopwatch for the whole sheet, owned here rather than inside the set
  // grid, so its time can be written into the set on every exit: stopping it,
  // starting another set's watch, ticking the set, COMPLETE, or closing.
  // It used to live in DistanceSets/PlankSets and only saved on its own ■.
  const [watch, setWatchState] = useState(null); // { setIdx, start }
  const watchRef = useRef(null);
  const [watchNow, setWatchNow] = useState(() => Date.now());
  const setsRef = useRef(sets);
  setsRef.current = sets;
  const latestRef = useRef({ exId, onSetsChange });
  latestRef.current = { exId, onSetsChange };

  const last = getLastPerformance(state, exId);
  const pr = state?.personalRecords?.[exId];
  // Sets carry display-unit weights while the modal is open, so convert back to
  // kg before estimating — otherwise an lbs user gets a 1RM 2.2× too high.
  const sessionBest1RM = best1RM(
    sets.map(s => ({
      done: s.done,
      weightKg: unit === 'lbs' ? kgFromDisplay(parseFloat(s.weightKg) || 0, unit) : (parseFloat(s.weightKg) || 0),
      reps: parseFloat(s.reps) || 0,
    }))
  );
  const isBarbell = !ex?.isBodyweight && !ex?.isPlank && baseWeightKg > 0
    && (EX_CATALOG_MAP[exId]?.equipment === 'barbell');

  // The exercise can disappear while the modal is open (cloud poll, midnight
  // rollover). Closing from an effect keeps every hook above unconditional —
  // returning early here would change the hook count and crash the render.
  useEffect(() => {
    if (!ex) onClose?.();
  }, [ex, onClose]);

  // Escape closes the sheet. Without it a desktop or keyboard user had no way
  // out except hitting the small × in the corner.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Report every change back to WorkoutTab so sets survive modal close
  useEffect(() => {
    onSetsChange?.(exId, sets);
  }, [sets]); // eslint-disable-line

  useEffect(() => {
    if (!watch) return undefined;
    const id = setInterval(() => setWatchNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [watch]);

  // Closing the sheet with the watch still running keeps the time.
  useEffect(() => () => {
    const w = watchRef.current;
    if (!w) return;
    const { exId: id, onSetsChange: report } = latestRef.current;
    report?.(id, stampTime(setsRef.current, w.setIdx, (Date.now() - w.start) / 1000, !!ex?.isPlank));
  }, []); // eslint-disable-line

  if (!ex) return null;

  function addExtraSet() {
    setSets(prev => [
      ...prev,
      { idx: prev.length, weightKg: displayWt, reps: '', rpe: 8, time: '', meters: '', timeText: '', done: false, isExtra: true }
    ]);
  }

  function updateSet(i, field, value) {
    setSets(prev => prev.map((s, idx) => idx === i ? editSet(ex, s, field, value) : s));
  }

  function setWatch(w) {
    watchRef.current = w;
    setWatchState(w);
    if (w) setWatchNow(w.start);
  }

  // Stops the running watch and writes its time into that set.
  function stopWatch() {
    const w = watchRef.current;
    if (!w) return;
    const secs = (Date.now() - w.start) / 1000;
    setWatch(null);
    setSets(prev => stampTime(prev, w.setIdx, secs, !!ex.isPlank));
  }

  function toggleWatch(i) {
    const was = watchRef.current;
    stopWatch();
    if (was?.setIdx !== i) setWatch({ setIdx: i, start: Date.now() });
  }

  const watchElapsed = watch ? Math.max(0, (watchNow - watch.start) / 1000) : 0;

  function toggleSetDone(i) {
    if (!canToggleSet(ex, sets[i])) {
      haptic('error');
      setRefusedSet(i);
      repsBoxes.current[i]?.focus();
      return;
    }
    setRefusedSet(null);
    if (watchRef.current?.setIdx === i) stopWatch();
    setSets(prev => {
      haptic(prev[i].done ? 'light' : 'tap');
      const next = prev.map((s, idx) => idx === i ? { ...s, done: !s.done } : s);
      // Start rest timer if we just checked a set (not the last)
      if (!prev[i].done && i < prev.length - 1) {
        setTimeout(() => {
          setTimer({
            exName: ex.name,
            setInfo: `Rest after Set ${i + 1} of ${prev.length}`,
            seconds: ex.restSec
          });
        }, 300);
      }
      return next;
    });
  }

  function handleComplete() {
    haptic('success');
    // Convert display weights to kg
    const dist = isDistanceExercise(ex);
    const w = watchRef.current;
    const finalSets = w ? stampTime(sets, w.setIdx, (Date.now() - w.start) / 1000, !!ex.isPlank) : sets;
    if (w) setWatch(null);
    const processedSets = finalSets.map(s => {
      const weightKg = Math.max(0, Math.min(1000, unit === 'lbs' ? kgFromDisplay(parseFloat(s.weightKg) || 0, unit) : (parseFloat(s.weightKg) || 0)));
      if (dist) {
        // Distance sets: metres + time. A ticked set left blank counts as the
        // target distance, the way a ticked weight set keeps its weight.
        const typed = parseFloat(s.meters);
        const hasTyped = Number.isFinite(typed) && typed > 0;
        const meters = hasTyped ? typed : (s.done ? Number(ex.reps) || 0 : 0);
        return {
          // No RPE column for distance sets: the default 8 would otherwise read
          // as "easy, add weight" on a run.
          ...s, weightKg: isLoadedDistance(ex) ? weightKg : 0, reps: 0, rpe: 0,
          meters: Math.min(100000, Math.max(0, meters)),
          // Blank but ticked: logged at target, excluded from 2-for-2 progression.
          metersAssumed: !hasTyped && !!s.done,
          time: parseDuration(s.timeText) ?? 0,
        };
      }
      return {
        ...s,
        weightKg,
        reps: Math.max(0, Math.min(100, parseFloat(s.reps) || 0)),
        rpe: parseInt(s.rpe) || 0,
        time: Math.max(0, parseFloat(s.time) || 0)
      };
    });
    onComplete(exId, processedSets);
    onClose();
  }


  function cycleTip() {
    setTipIdx(i => (i + 1) % formTips.length);
  }

  const doneCount = sets.filter(s => s.done).length;

  return createPortal(
    <>
      <div
        className="fq-sheet-backdrop"
        role="presentation"
        style={{
          zIndex: 9990,
          background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
        }}
        onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
          className="fq-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={ex.name}
          style={{
            background: 'linear-gradient(180deg, rgba(14,20,42,0.97), rgba(7,10,20,0.98))',
            backdropFilter: 'blur(24px)',
            WebkitBackdropFilter: 'blur(24px)',
            border: '1px solid rgba(0,229,255,0.25)',
            borderBottom: 'none',
            overflowY: 'auto', WebkitOverflowScrolling: 'touch',
            overscrollBehavior: 'contain',
            boxShadow: '0 -8px 40px rgba(0,0,0,0.45)',
          }}
        >
          {/* Handle */}
          <div className="fq-sheet__handle" style={{ width: 34, height: 4, background: 'rgba(255,255,255,0.12)', borderRadius: 4, margin: '10px auto 0' }} />

          {/* Header */}
          <div style={{ padding: '14px 18px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 10, fontWeight: 800, letterSpacing: '0.26em', color: 'var(--color-action)', marginBottom: 4 }}>
                {isDeload ? 'DELOAD · EXERCISE' : 'EXERCISE'}
              </div>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-xl)', fontWeight: 900, color: '#fff', letterSpacing: '0.02em', textTransform: 'uppercase', minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.15 }}>{ex.name}</h2>
            </div>
            <button onClick={onClose} aria-label="Close" style={{
              width: 44, height: 44, border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(255,255,255,0.04)', color: 'var(--color-text-secondary)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', flexShrink: 0,
            }}><X size={18} /></button>
          </div>

          <div style={{ padding: '0 18px 18px' }}>
            {/* Note */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {[
                isDistanceExercise(ex) ? `${formatDistance(ex.reps)} / set` : `RPE ${isDeload ? '5-6' : ex.rpe}`,
                ex.rest && `Rest ${ex.rest}`,
              ].filter(Boolean).map(t => (
                <span key={t} style={{ fontSize: 11, fontWeight: 600, padding: '4px 8px', background: 'rgba(0,229,255,0.08)', color: 'var(--color-text-secondary)' }}>{t}</span>
              ))}
            </div>
            {ex.note && (
              <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 12, lineHeight: 1.5 }}>{ex.note}</div>
            )}

            {/* Form tip — persistent banner, rotates per tip index */}
            {formTips.length > 0 && (
              <div style={{
                display: 'flex', alignItems: 'flex-start', gap: 10,
                padding: 'var(--space-3) var(--space-4)',
                marginBottom: 14,
                background: 'rgba(179,136,255,0.07)',
                border: '1px solid rgba(179,136,255,0.25)',
              }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0, marginTop: 2, fontFamily: 'var(--font-display)', fontSize: 9, fontWeight: 800, letterSpacing: '0.2em', color: 'var(--color-accent-purple)' }}>
                  <Lightbulb size={13} aria-hidden="true" /> FORM
                </span>
                <div style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
                  {formTips[tipIdx % formTips.length]}
                </div>
              </div>
            )}

            {alreadyDone && det ? (
              // Already completed
              <div style={{ textAlign: 'center', padding: '24px 0' }}>
                <div className="fq-pop fq-hex" style={{
                  width: 64, height: 72, margin: '0 auto 12px', background: 'var(--green)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}><Check size={30} strokeWidth={3} color="#05070f" aria-hidden="true" /></div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700, color: 'var(--green)', marginBottom: 8 }}>
                  COMPLETED
                </div>
                <div style={{ fontSize: 13, color: 'var(--text2)' }}>
                  {det.setsCompleted}/{det.setsPrescribed} sets
                  {det.extraSets > 0 ? ` (+${det.extraSets} extra)` : ''}
                  {det.volume > 0 ? ` • ${Math.round(det.volume)} kg volume` : ''}
                </div>
                {det.maxRPE > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>Max RPE: {det.maxRPE}</div>
                )}
              </div>
            ) : (
              <>
                {/* Reference numbers — last session, personal best, live 1RM */}
                <ReferenceStrip last={last} pr={pr} unit={unit} sessionBest1RM={sessionBest1RM} />

                {/* Plate calculator — barbell lifts only */}
                {isBarbell && (
                  <>
                    <button
                      onClick={() => setShowPlates(o => !o)}
                      aria-expanded={showPlates}
                      style={{
                        width: '100%', minHeight: 40, marginBottom: 'var(--space-3)',
                        display: 'flex', alignItems: 'center', gap: 8,
                        padding: '9px var(--space-3)',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--color-border-medium)',
                        background: showPlates ? 'var(--color-action-muted)' : 'rgba(255,255,255,0.03)',
                        color: showPlates ? 'var(--color-action)' : 'var(--color-text-secondary)',
                        fontSize: 'var(--text-sm)', fontWeight: 600, textAlign: 'left',
                      }}
                    >
                      <Calculator size={15} />
                      <span style={{ flex: 1 }}>Plate calculator</span>
                      <span style={{ fontSize: 11, color: 'var(--color-text-tertiary)' }}>
                        {showPlates ? 'Hide' : 'Show'}
                      </span>
                    </button>
                    {showPlates && <PlateCalculator targetKg={baseWeightKg} unit={unit} />}
                  </>
                )}

                {/* Sets */}
                <div style={{ background: 'rgba(14,20,40,0.85)', padding: 12, marginBottom: 12, border: '1px solid rgba(0,229,255,0.14)' }}>
                  {ex.isPlank ? (
                    <PlankSets sets={sets} onToggle={toggleSetDone} onUpdate={updateSet}
                      watch={watch} elapsed={watchElapsed} onWatch={toggleWatch} />
                  ) : isDistanceExercise(ex) ? (
                    <DistanceSets sets={sets} unit={unit} displayWt={displayWt} ex={ex}
                      onToggle={toggleSetDone} onUpdate={updateSet}
                      watch={watch} elapsed={watchElapsed} onWatch={toggleWatch} />
                  ) : (
                    <WeightSets sets={sets} unit={unit} displayWt={displayWt} ex={ex}
                      onToggle={toggleSetDone} onUpdate={updateSet}
                      refusedSet={refusedSet} repsBoxes={repsBoxes} />
                  )}
                  <button onClick={addExtraSet} style={{
                    width: '100%', padding: 8, marginTop: 6,
                    minHeight: 'var(--tap-target)',
                    border: '1px dashed rgba(0,229,255,0.3)',
                    background: 'transparent', color: 'var(--color-action)',
                    fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 800, letterSpacing: '0.16em',
                  }}>+ EXTRA SET</button>
                </div>

                {/* Sticky action footer — with six sets and the plate panel
                    open, the complete button used to scroll out of reach, so
                    finishing an exercise meant scrolling back down first. */}
                <div style={{
                  position: 'sticky', bottom: 0, zIndex: 2,
                  margin: '0 -18px', padding: '12px 18px calc(4px + var(--safe-area-bottom))',
                  background: 'linear-gradient(180deg, rgba(7,10,20,0), rgba(7,10,20,0.96) 28%)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                }}>
                  <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: `repeat(${sets.length}, minmax(0, 1fr))`, gap: 4, marginBottom: 6 }}>
                    {sets.map((st, i) => (
                      <div key={i} style={{
                        height: 4,
                        background: st.done ? 'var(--color-success)' : 'rgba(255,255,255,0.08)',
                        boxShadow: st.done ? '0 0 8px rgba(0,230,118,0.6)' : 'none',
                        transition: 'background 0.25s, box-shadow 0.25s',
                      }} />
                    ))}
                  </div>
                  <div style={{
                    textAlign: 'center', marginBottom: 10,
                    fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)',
                  }}>
                    {doneCount}/{sets.length} sets checked
                  </div>
                  <button onClick={() => setShowConfirm(true)} className="fq-press fq-skew" style={{
                    width: '100%', minHeight: 52, padding: 14, border: 'none',
                    background: doneCount > 0
                      ? 'linear-gradient(90deg, var(--color-action), #00b8d4)'
                      : 'rgba(255,255,255,0.06)',
                    fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 900,
                    color: doneCount > 0 ? '#05070f' : 'var(--color-text-tertiary)',
                    letterSpacing: '0.16em',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    boxShadow: doneCount > 0 ? '0 0 24px rgba(0,229,255,0.4)' : 'none',
                    transition: 'background var(--transition-normal), color var(--transition-normal)',
                  }}>
                    <Check size={16} /> COMPLETE EXERCISE
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Rest Timer */}
      <RestTimer
        visible={!!timer}
        exName={timer?.exName}
        setInfo={timer?.setInfo}
        seconds={timer?.seconds || 0}
        onSkip={() => setTimer(null)}
        onDone={() => setTimer(null)}
      />

      {/* Confirm dialog */}
      {showConfirm && (
        <ConfirmModal
          exName={ex.name}
          doneCount={doneCount}
          totalSets={sets.length}
          baseSets={baseSets}
          onCancel={() => setShowConfirm(false)}
          onConfirm={() => { setShowConfirm(false); handleComplete(); }}
        />
      )}
    </>,
    document.body
  );
}

function WeightSets({ sets, unit, displayWt, ex, onToggle, onUpdate, refusedSet, repsBoxes }) {
  return (
    <>
      <div style={{
        display: 'grid', gridTemplateColumns: '20px 3fr 3fr 2fr 40px',
        gap: 6, marginBottom: 6, paddingBottom: 6,
        borderBottom: '1px solid rgba(255,255,255,0.05)'
      }}>
        {['#', unit.toUpperCase(), 'REPS', 'RPE', ''].map((h, i) => (
          <span key={i} style={{ fontFamily: 'var(--font-display)', fontSize: 11, color: 'var(--text3)', textAlign: 'center', fontWeight: 600, letterSpacing: 0.5 }}>{h}</span>
        ))}
      </div>
      {sets.map((s, i) => {
        const repsMissing = refusedSet === i && !canToggleSet(ex, s);
        return (
        <React.Fragment key={i}>
        <div style={{
          display: 'grid', gridTemplateColumns: '20px 3fr 3fr 2fr 40px', gap: 6, marginBottom: 6, alignItems: 'center',
          padding: '4px 2px', margin: '0 -2px 6px',
          background: s.done ? 'rgba(0,230,118,0.07)' : 'transparent',
          boxShadow: s.done ? 'inset 0 0 0 1px rgba(0,230,118,0.25)' : 'none',
          transition: 'background 0.25s, box-shadow 0.25s',
        }}>
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 10, color: s.isExtra ? 'var(--cyan)' : 'var(--text3)', textAlign: 'center', fontWeight: 600 }}>
            {i + 1}{s.isExtra ? '+' : ''}
          </span>
          <input
            type="number" inputMode="decimal"
            value={s.weightKg}
            onChange={e => onUpdate(i, 'weightKg', e.target.value)}
            placeholder={String(displayWt)}
            style={inputStyle}
          />
          <input
            ref={el => { repsBoxes.current[i] = el; }}
            type="number" inputMode="numeric"
            aria-label={`Set ${i + 1} reps`} aria-invalid={repsMissing || undefined}
            value={s.reps}
            onChange={e => onUpdate(i, 'reps', e.target.value)}
            placeholder={String(ex.reps)}
            style={repsMissing ? { ...inputStyle, border: '1px solid var(--color-warning)' } : inputStyle}
          />
          <select value={s.rpe} onChange={e => onUpdate(i, 'rpe', e.target.value)} style={selectStyle}>
            <option value="">-</option>
            {[6,7,8,9,10].map(v => <option key={v} value={v}>{v}</option>)}
          </select>
          <button onClick={() => onToggle(i)} aria-label={`${s.done ? 'Undo' : 'Complete'} set ${i + 1}`} aria-pressed={s.done} style={{
            width: 40, height: 48, flexShrink: 0,
            border: `2px solid ${s.done ? 'var(--green)' : 'rgba(0,229,255,0.35)'}`,
            background: s.done ? 'var(--green)' : 'transparent',
            color: s.done ? '#05070f' : 'var(--color-action)',
            boxShadow: s.done ? '0 0 12px rgba(0,230,118,0.5)' : 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'all 0.2s'
          }}><Check size={18} strokeWidth={3} aria-hidden="true" /></button>
        </div>
        {repsMissing && (
          <div role="alert" style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-warning)', textAlign: 'center', marginBottom: 8 }}>
            Enter reps first
          </div>
        )}
        </React.Fragment>
        );
      })}
    </>
  );
}

/**
 * Sets for runs, ergs, sleds and carries: metres and time, plus load when
 * the exercise carries one (sled, farmers carry, sandbag). A stopwatch fills
 * the time. Time is typed as m:ss.
 */
function DistanceSets({ sets, unit, displayWt, ex, onToggle, onUpdate, watch, elapsed, onWatch }) {
  const loaded = isLoadedDistance(ex);
  const running = watch ? { setIdx: watch.setIdx, elapsed } : null;
  const toggleWatch = onWatch;

  const cols = loaded ? '20px 1.2fr 1.2fr 1.5fr 44px 40px' : '20px 1.4fr 1.6fr 44px 40px';
  const heads = loaded ? ['#', unit.toUpperCase(), 'M', 'TIME', '', ''] : ['#', 'M', 'TIME', '', ''];
  const small = { ...inputStyle, fontSize: 16 };

  return (
    <>
      <div style={{
        display: 'grid', gridTemplateColumns: cols, gap: 6, marginBottom: 6, paddingBottom: 6,
        borderBottom: '1px solid rgba(255,255,255,0.05)',
      }}>
        {heads.map((h, i) => (
          <span key={i} style={{ fontFamily: 'var(--font-display)', fontSize: 11, color: 'var(--text3)', textAlign: 'center', fontWeight: 600, letterSpacing: 0.5 }}>{h}</span>
        ))}
      </div>
      {sets.map((s, i) => {
        const isRunning = running?.setIdx === i;
        return (
          <div key={i} style={{
            display: 'grid', gridTemplateColumns: cols, gap: 6, alignItems: 'center',
            padding: '4px 2px', margin: '0 -2px 6px',
            background: s.done ? 'rgba(0,230,118,0.07)' : 'transparent',
            boxShadow: s.done ? 'inset 0 0 0 1px rgba(0,230,118,0.25)' : 'none',
          }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 10, color: s.isExtra ? 'var(--cyan)' : 'var(--text3)', textAlign: 'center', fontWeight: 600 }}>
              {i + 1}{s.isExtra ? '+' : ''}
            </span>
            {loaded && (
              <input type="number" inputMode="decimal" aria-label={`Set ${i + 1} weight`}
                value={s.weightKg} onChange={e => onUpdate(i, 'weightKg', e.target.value)}
                placeholder={String(displayWt)} style={small} />
            )}
            <input type="number" inputMode="numeric" aria-label={`Set ${i + 1} metres`}
              value={s.meters ?? ''} onChange={e => onUpdate(i, 'meters', e.target.value)}
              placeholder={String(ex.reps)} style={small} />
            <input type="text" inputMode="numeric" aria-label={`Set ${i + 1} time (minutes:seconds)`}
              value={isRunning ? formatDuration(running.elapsed) : (s.timeText ?? '')}
              readOnly={isRunning}
              onChange={e => onUpdate(i, 'timeText', e.target.value)}
              placeholder="m:ss" style={small} />
            <button onClick={() => toggleWatch(i)} aria-label={isRunning ? `Stop timer for set ${i + 1}` : `Start timer for set ${i + 1}`} style={{
              height: 48, border: `1px solid ${isRunning ? 'rgba(255,109,0,0.4)' : 'rgba(255,255,255,0.1)'}`,
              background: isRunning ? 'rgba(255,109,0,0.12)' : 'rgba(255,255,255,0.04)',
              color: isRunning ? 'var(--fire2)' : 'var(--text3)',
              fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 12,
            }}>{isRunning ? '■' : '▶'}</button>
            <button onClick={() => onToggle(i)} aria-label={`${s.done ? 'Undo' : 'Complete'} set ${i + 1}`} aria-pressed={s.done} style={{
              width: 40, height: 48,
              border: `2px solid ${s.done ? 'var(--green)' : 'rgba(0,229,255,0.35)'}`,
              background: s.done ? 'var(--green)' : 'transparent',
              color: s.done ? '#05070f' : 'var(--color-action)',
              boxShadow: s.done ? '0 0 12px rgba(0,230,118,0.5)' : 'none',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}><Check size={18} strokeWidth={3} aria-hidden="true" /></button>
          </div>
        );
      })}
    </>
  );
}

function PlankSets({ sets, onToggle, onUpdate, watch, elapsed, onWatch }) {
  const activeTimer = watch ? { setIdx: watch.setIdx, elapsed: Math.round(elapsed) } : null;
  const startTimer = onWatch;

  return (
    <>
      <div style={{
        display: 'grid', gridTemplateColumns: '20px 1fr 56px 40px',
        gap: 6, marginBottom: 6, paddingBottom: 6,
        borderBottom: '1px solid rgba(255,255,255,0.05)'
      }}>
        {['#', 'SECONDS', 'TIMER', ''].map((h, i) => (
          <span key={i} style={{ fontFamily: 'var(--font-display)', fontSize: 11, color: 'var(--text3)', textAlign: 'center', fontWeight: 600 }}>{h}</span>
        ))}
      </div>
      {sets.map((s, i) => {
        const isRunning = activeTimer?.setIdx === i;
        const elapsed = isRunning ? activeTimer.elapsed : null;
        return (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '20px 1fr 56px 40px', gap: 6, marginBottom: 6, alignItems: 'center' }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 10, color: s.isExtra ? 'var(--cyan)' : 'var(--text3)', textAlign: 'center' }}>
              {i + 1}{s.isExtra ? '+' : ''}
            </span>
            <input
              type="number" inputMode="numeric"
              value={s.time} onChange={e => onUpdate(i, 'time', e.target.value)}
              placeholder="45-60"
              style={inputStyle}
            />
            <button onClick={() => startTimer(i)} style={{
              height: 48, fontSize: isRunning ? 13 : 11,
              border: `1px solid ${isRunning ? 'rgba(255,109,0,0.4)' : 'rgba(255,255,255,0.1)'}`,
              background: isRunning ? 'rgba(255,109,0,0.12)' : 'rgba(255,255,255,0.04)',
              color: isRunning ? 'var(--fire2)' : 'var(--text3)',
              fontFamily: 'var(--font-display)', fontWeight: 700, cursor: 'pointer',
              animation: isRunning ? 'timerPulse 1.2s ease-in-out infinite' : 'none'
            }}>
              {isRunning ? `${elapsed}s` : '▶'}
            </button>
            <button onClick={() => onToggle(i)} aria-label={`${s.done ? 'Undo' : 'Complete'} set ${i + 1}`} aria-pressed={s.done} style={{
              width: 40, height: 48,
              border: `2px solid ${s.done ? 'var(--green)' : 'rgba(0,229,255,0.35)'}`,
              background: s.done ? 'var(--green)' : 'transparent',
              color: s.done ? '#05070f' : 'var(--color-action)',
              boxShadow: s.done ? '0 0 12px rgba(0,230,118,0.5)' : 'none',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}><Check size={18} strokeWidth={3} aria-hidden="true" /></button>
          </div>
        );
      })}
    </>
  );
}

function ConfirmModal({ exName, doneCount, totalSets, baseSets, onCancel, onConfirm }) {
  const missed = Math.max(0, baseSets - doneCount);
  return createPortal(
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9995,
      background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center'
    }}>
      <div style={{
        background: 'var(--bg2)', border: '1px solid var(--card-border)',
        borderRadius: 18, padding: '24px 20px',
        width: 'calc(100% - 40px)', maxWidth: 340, textAlign: 'center'
      }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700, marginBottom: 6 }}>Complete Exercise?</h3>
        <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 6 }}>{exName}</p>
        <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 18, lineHeight: 1.6 }}>
          {doneCount}/{totalSets} sets checked
          {missed > 0 ? `\nHeads up: ${missed} prescribed set${missed > 1 ? 's' : ''} not checked` : ''}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onCancel} style={{
            flex: 1, padding: 12, borderRadius: 12, border: 'none',
            background: 'rgba(255,255,255,0.06)', color: 'var(--text2)',
            fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 700
          }}>CANCEL</button>
          <button onClick={onConfirm} style={{
            flex: 1, padding: 12, borderRadius: 12, border: 'none',
            background: 'linear-gradient(135deg, var(--cyan2), var(--cyan))',
            color: 'var(--bg)', fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 700
          }}>COMPLETE</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

const inputStyle = {
  width: '100%', height: 48, borderRadius: 0,
  border: '1px solid rgba(0,229,255,0.22)',
  background: '#05070f',
  color: '#fff', fontFamily: 'var(--font-display)',
  fontSize: 20, fontWeight: 600, textAlign: 'center', padding: '0 4px',
  transition: 'border-color var(--transition-normal)',
};

const selectStyle = {
  width: '100%', height: 48, borderRadius: 0,
  border: '1px solid rgba(0,229,255,0.22)',
  background: '#05070f',
  color: 'var(--color-text-primary)', fontFamily: 'var(--font-primary)',
  fontSize: 16, fontWeight: 600, textAlign: 'center',
  WebkitAppearance: 'none', appearance: 'none', padding: '0 4px'
};
