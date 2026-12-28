import React from 'react';
import { EXERCISES } from '../data/gameData';
import { EX_CATALOG, lookupExName } from '../data/exerciseCatalog';
import { convertWeight } from '../utils/gameLogic';
import { suggestionLabel } from '../utils/progression';
import { Zap, Dumbbell, Weight, Flame, TrendingDown, Ruler, Medal, Moon } from 'lucide-react';
import CountUp from './CountUp';

// Combined lookup: program defaults + full catalog, keyed by id
const ALL_EXERCISES = (() => {
  const map = {};
  [...EXERCISES, ...EX_CATALOG].forEach(e => { if (!map[e.id]) map[e.id] = e; });
  return map;
})();

export default function StatsTab({ state }) {
  const { unit, overloadSuggestions, personalRecords, liftWeights, weeklyCheckins } = state;

  // Collect all exercises to show in Lift Progression:
  // 1. Any exercise that has a recorded liftWeight
  // 2. Any non-bodyweight exercise in the current dayTemplates
  const trackedIds = new Set(
    Object.entries(liftWeights || {})
      .filter(([, wt]) => wt > 0)
      .map(([id]) => id)
  );
  Object.values(state.dayTemplates || {}).forEach(t => {
    (t.exercises || []).forEach(e => {
      if (!e.isBodyweight && !e.isPlank) trackedIds.add(e.id);
    });
  });
  // Fall back to the 5 default exercises if nothing tracked yet
  if (trackedIds.size === 0) {
    EXERCISES.filter(e => !e.isPlank && !e.isBodyweight).forEach(e => trackedIds.add(e.id));
  }
  const liftExercises = [...trackedIds]
    .map(id => ({ id, ...(ALL_EXERCISES[id] || {}) }))
    .filter(e => e.name && !e.isPlank && !e.isBodyweight)
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  return (
    <div>
      <SectionTitle>Power Stats</SectionTitle>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
        <StatCard Icon={Zap} value={state.totalXp || 0} label="Total XP" color="var(--cyan)" />
        <StatCard Icon={Dumbbell} value={state.totalSessions || 0} label="Sessions" color="var(--fire2)" />
        <StatCard Icon={Weight} value={(state.totalVolume || 0) / 1000} decimals={1} suffix="k" label={`Volume (${unit})`} color="var(--purple)" />
        <StatCard Icon={Flame} value={state.bestStreak || 0} label="Best Streak" color="var(--green)" />
      </div>

      <SectionTitle>Weight Trend</SectionTitle>
      <WeightChart checkins={weeklyCheckins || []} unit={unit} />

      <SectionTitle>Waist Trend</SectionTitle>
      <WaistChart checkins={weeklyCheckins || []} />

      <SectionTitle>Sleep Trend</SectionTitle>
      <SleepChart checkins={weeklyCheckins || []} />

      <SectionTitle>Personal Records</SectionTitle>
      <PRSection prs={personalRecords || {}} unit={unit} liftWeights={liftWeights} />

      <SectionTitle>Lift Progression</SectionTitle>
      {liftExercises.map(ex => {
        const wt = liftWeights?.[ex.id] ?? ex.startKg ?? 0;
        const convWt = convertWeight(wt, unit);
        const startKg = ex.startKg ?? 0;
        const startConv = convertWeight(startKg, unit);
        const gain = convWt - startConv;
        const sug = overloadSuggestions?.[ex.id];
        const pr = personalRecords?.[ex.id];
        const progressPct = startKg > 0
          ? Math.min(100, Math.max(0, ((wt - startKg) / Math.max(startKg * 0.5, 20)) * 100))
          : (wt > 0 ? 30 : 0);
        return (
          <div key={ex.id} style={{
            background: 'var(--card)', border: '1px solid var(--card-border)',
            borderRadius: 14, padding: '14px 16px', marginBottom: 10,
            backdropFilter: 'blur(20px)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{ex.name || lookupExName(ex.id)}</span>
                {sug === 'increase' && <MiniTag color="var(--green)" bg="rgba(0,230,118,0.12)" border="rgba(0,230,118,0.2)">{suggestionLabel(sug, ex)}</MiniTag>}
                {sug === 'repeat'   && <MiniTag color="var(--gold)"  bg="rgba(255,214,0,0.1)"   border="rgba(255,214,0,0.2)">{suggestionLabel(sug, ex)}</MiniTag>}
                {sug === 'deload'   && <MiniTag color="var(--red)"   bg="rgba(255,23,68,0.1)"   border="rgba(255,23,68,0.2)">{suggestionLabel(sug, ex)}</MiniTag>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0, gap: 6, fontSize: 12, color: 'var(--text2)' }}>
                <span style={{ fontWeight: 700 }}>{convWt > 0 ? `${convWt} ${unit}` : '—'}</span>
                {gain > 0.1 && <span style={{ color: 'var(--green)' }}>+{gain.toFixed(1)}</span>}
                {pr && <span style={{
                  fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 700, padding: '2px 5px',
                  borderRadius: 4, background: 'rgba(255,214,0,0.12)', color: 'var(--gold)',
                  border: '1px solid rgba(255,214,0,0.25)'
                }}>PR</span>}
              </div>
            </div>
            <div style={{ height: 5, background: 'rgba(0,229,255,0.08)', borderRadius: 6, overflow: 'hidden' }}>
              <div className="fq-grow-x" style={{
                height: '100%', borderRadius: 6,
                background: 'linear-gradient(90deg, #00b8d4, var(--cyan))',
                boxShadow: '0 0 8px rgba(0,229,255,0.6)',
                width: `${progressPct}%`,
                transition: 'width 0.6s'
              }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StatCard({ Icon, value, decimals = 0, suffix = '', label, color }) {
  return (
    <div className="fq-cut" style={{
      background: 'linear-gradient(160deg, #141b36, #0c1226)', border: '1px solid rgba(179,136,255,0.18)', '--fq-cut-border': 'rgba(179,136,255,0.18)',
      padding: 14, textAlign: 'center',
    }}>
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
        <Icon size={20} color={color} style={{ filter: `drop-shadow(0 0 6px ${color})` }} aria-hidden="true" />
      </div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, marginBottom: 2, color, fontVariantNumeric: 'tabular-nums' }}>
        <CountUp value={value} from={0} duration={1200} decimals={decimals} format={decimals ? undefined : n => n.toLocaleString()} />{suffix}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text2)', fontWeight: 500, letterSpacing: 0.4 }}>{label}</div>
    </div>
  );
}

function WeightChart({ checkins, unit }) {
  if (checkins.length < 2) {
    return (
      <div style={{
        background: 'var(--card)', border: '1px solid var(--card-border)',
        borderRadius: 14, padding: '18px 16px', marginBottom: 16, textAlign: 'center'
      }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}><TrendingDown size={28} color="var(--cyan)" aria-hidden="true" /></div>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text2)', marginBottom: 4 }}>
          {checkins.length === 0 ? 'No check-ins yet' : 'Need one more check-in'}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text3)', lineHeight: 1.6 }}>
          {checkins.length === 0
            ? 'Complete your first Sunday check-in to start tracking your weight trend. Tap the More → Check-in tab every Sunday.'
            : 'Submit one more Sunday check-in to unlock your weight trend chart.'}
        </div>
      </div>
    );
  }
  const weights = checkins.map(c => c.weight);
  const minW = Math.min(...weights) - 1;
  const maxW = Math.max(...weights) + 1;
  const range = maxW - minW || 1;
  const W = 280, H = 120, PAD = 8;
  const step = (W - PAD * 2) / (weights.length - 1);

  let path = 'M';
  const dots = weights.map((wt, i) => {
    const x = PAD + i * step;
    const y = H - ((wt - minW) / range) * H;
    path += `${i ? 'L' : ''}${x.toFixed(1)},${y.toFixed(1)} `;
    return { x: x.toFixed(1), y: y.toFixed(1) };
  });
  const areaPath = path + `L${W},${H} L0,${H} Z`;

  const first = weights[0], last = weights[weights.length - 1];
  const change = last - first;
  const rate = checkins.length > 1 ? change / (checkins.length - 1) : 0;
  const rateColor = rate >= -0.5 && rate <= -0.3 ? 'var(--green)' : rate < -0.5 ? 'var(--fire2)' : 'var(--cyan)';

  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--card-border)',
      borderRadius: 14, padding: 16, marginBottom: 16, backdropFilter: 'blur(20px)'
    }}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Body Weight Trend</div>
      <div style={{ position: 'relative', height: H, overflow: 'hidden' }}>
        <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <defs>
            <linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--cyan)" stopOpacity="0.2" />
              <stop offset="100%" stopColor="var(--cyan)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaPath} className="fq-fade-late" fill="url(#cg)" />
          <path d={path} pathLength="1" className="fq-line" fill="none" stroke="var(--cyan)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          {dots.map((d, i) => (
            <circle key={i} className="fq-fade-late" cx={d.x} cy={d.y} r="4" fill="var(--cyan)" stroke="var(--bg)" strokeWidth="2" />
          ))}
        </svg>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-around', marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.04)' }}>
        {[
          { val: `${first} ${unit}`, lbl: 'Start', color: 'var(--text)' },
          { val: `${last} ${unit}`, lbl: 'Current', color: 'var(--cyan)' },
          { val: `${change >= 0 ? '+' : ''}${change.toFixed(1)}`, lbl: 'Change', color: rateColor },
          { val: `${rate >= 0 ? '+' : ''}${rate.toFixed(2)}/wk`, lbl: 'Rate', color: rateColor }
        ].map((s, i) => (
          <div key={i} style={{ textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 700, color: s.color }}>{s.val}</div>
            <div style={{ fontSize: 10, color: 'var(--text3)', marginTop: 2 }}>{s.lbl}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function WaistChart({ checkins }) {
  const withWaist = checkins.filter(c => c.waist > 0);
  if (withWaist.length < 2) {
    return (
      <div style={{
        background: 'var(--card)', border: '1px solid var(--card-border)',
        borderRadius: 14, padding: '18px 16px', marginBottom: 16, textAlign: 'center'
      }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}><Ruler size={28} color="var(--purple)" aria-hidden="true" /></div>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text2)', marginBottom: 4 }}>
          {withWaist.length === 0 ? 'No waist data yet' : 'Need one more waist entry'}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text3)', lineHeight: 1.6 }}>
          {withWaist.length === 0
            ? 'Include your waist measurement in your Sunday check-in to track recomposition progress.'
            : 'Submit one more Sunday check-in with waist data to unlock this chart.'}
        </div>
      </div>
    );
  }
  const waists = withWaist.map(c => c.waist);
  const minW = Math.min(...waists) - 1;
  const maxW = Math.max(...waists) + 1;
  const range = maxW - minW || 1;
  const W = 280, H = 90, PAD = 8;
  const step = (W - PAD * 2) / (waists.length - 1);

  let path = 'M';
  const dots = waists.map((wt, i) => {
    const x = PAD + i * step;
    const y = H - ((wt - minW) / range) * H;
    path += `${i ? 'L' : ''}${x.toFixed(1)},${y.toFixed(1)} `;
    return { x: x.toFixed(1), y: y.toFixed(1) };
  });
  const areaPath = path + `L${W},${H} L0,${H} Z`;
  const first = waists[0], last = waists[waists.length - 1];
  const change = last - first;
  const changeColor = change < 0 ? 'var(--green)' : change === 0 ? 'var(--cyan)' : 'var(--fire2)';

  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--card-border)',
      borderRadius: 14, padding: 16, marginBottom: 16, backdropFilter: 'blur(20px)'
    }}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Waist Trend (cm)</div>
      <div style={{ position: 'relative', height: H, overflow: 'hidden' }}>
        <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <defs>
            <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--purple)" stopOpacity="0.2" />
              <stop offset="100%" stopColor="var(--purple)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaPath} className="fq-fade-late" fill="url(#wg)" />
          <path d={path} pathLength="1" className="fq-line" fill="none" stroke="var(--purple)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          {dots.map((d, i) => (
            <circle key={i} className="fq-fade-late" cx={d.x} cy={d.y} r="4" fill="var(--purple)" stroke="var(--bg)" strokeWidth="2" />
          ))}
        </svg>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-around', marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.04)' }}>
        {[
          { val: `${first}cm`, lbl: 'Start', color: 'var(--text)' },
          { val: `${last}cm`, lbl: 'Current', color: 'var(--purple)' },
          { val: `${change >= 0 ? '+' : ''}${change.toFixed(1)}cm`, lbl: 'Change', color: changeColor }
        ].map((s, i) => (
          <div key={i} style={{ textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 700, color: s.color }}>{s.val}</div>
            <div style={{ fontSize: 10, color: 'var(--text3)', marginTop: 2 }}>{s.lbl}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PRSection({ prs, unit, liftWeights }) {
  // Show every exercise that has a recorded PR, across all known exercises
  const prEntries = Object.entries(prs).filter(([, pr]) => pr?.weight > 0);
  const hasPRs = prEntries.length > 0;
  return (
    <div style={{
      background: 'var(--card)', border: '1px solid rgba(255,214,0,0.15)',
      borderRadius: 14, padding: '14px 16px', marginBottom: 16, backdropFilter: 'blur(20px)'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 700, color: 'var(--gold)', marginBottom: 10 }}><Medal size={16} aria-hidden="true" /> Personal Records</div>
      {!hasPRs ? (
        <div style={{ textAlign: 'center', padding: 10, color: 'var(--text3)', fontSize: 12 }}>
          Complete workouts to set your first PRs!
        </div>
      ) : (
        prEntries
          .filter(([id]) => !ALL_EXERCISES[id]?.isPlank)
          .sort((a, b) => (b[1].weight || 0) - (a[1].weight || 0))
          .map(([exId, pr]) => {
            const name = ALL_EXERCISES[exId]?.name || lookupExName(exId);
            return (
              <div key={exId} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,0.04)'
              }}>
                <div>
                  <div style={{ fontSize: 13, color: 'var(--text2)' }}>{name}</div>
                  <div style={{ fontSize: 10, color: 'var(--text3)', marginTop: 1 }}>Week {pr.week} • {pr.date}</div>
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 700, color: 'var(--gold)' }}>
                  {convertWeight(pr.weight, unit)} {unit}
                </div>
              </div>
            );
          })
      )}
    </div>
  );
}

function SleepChart({ checkins }) {
  const withSleep = checkins.filter(c => c.sleep > 0);
  if (withSleep.length === 0) {
    return (
      <div style={{
        background: 'var(--card)', border: '1px solid var(--card-border)',
        borderRadius: 14, padding: '18px 16px', marginBottom: 16, textAlign: 'center'
      }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}><Moon size={28} color="var(--purple)" aria-hidden="true" /></div>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text2)', marginBottom: 4 }}>No sleep data yet</div>
        <div style={{ fontSize: 12, color: 'var(--text3)', lineHeight: 1.6 }}>
          Log your average nightly sleep hours in your Sunday check-in to track recovery trends.
        </div>
      </div>
    );
  }

  const sleeps = withSleep.map(c => c.sleep);
  const avg = sleeps.reduce((a, b) => a + b, 0) / sleeps.length;
  const minS = Math.max(0, Math.min(...sleeps) - 0.5);
  const maxS = Math.max(...sleeps) + 0.5;
  const range = maxS - minS || 1;
  const W = 280, H = 80, PAD = 8;
  const step = sleeps.length > 1 ? (W - PAD * 2) / (sleeps.length - 1) : W;

  let path = 'M';
  const dots = sleeps.map((s, i) => {
    const x = sleeps.length > 1 ? PAD + i * step : W / 2;
    const y = H - ((s - minS) / range) * H;
    path += `${i ? 'L' : ''}${x.toFixed(1)},${y.toFixed(1)} `;
    return { x: x.toFixed(1), y: y.toFixed(1), val: s };
  });

  const targetY = H - ((7 - minS) / range) * H;
  const last = sleeps[sleeps.length - 1];
  const sleepColor = last >= 7 ? 'var(--green)' : last >= 6 ? 'var(--gold)' : 'var(--red)';

  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--card-border)',
      borderRadius: 14, padding: 16, marginBottom: 16, backdropFilter: 'blur(20px)'
    }}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Avg Sleep (hrs/night)</div>
      <div style={{ position: 'relative', height: H, overflow: 'hidden' }}>
        <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <defs>
            <linearGradient id="slg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--purple)" stopOpacity="0.2" />
              <stop offset="100%" stopColor="var(--purple)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* 7hr target line */}
          {targetY >= 0 && targetY <= H && (
            <line x1="0" y1={targetY.toFixed(1)} x2={W} y2={targetY.toFixed(1)}
              stroke="rgba(0,230,118,0.3)" strokeWidth="1" strokeDasharray="4,4" />
          )}
          {sleeps.length > 1 && (
            <path d={path + `L${W},${H} L0,${H} Z`} className="fq-fade-late" fill="url(#slg)" />
          )}
          {sleeps.length > 1 && (
            <path d={path} pathLength="1" className="fq-line" fill="none" stroke="var(--purple)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          )}
          {dots.map((d, i) => (
            <circle key={i} className="fq-fade-late" cx={d.x} cy={d.y} r="4" fill="var(--purple)" stroke="var(--bg)" strokeWidth="2" />
          ))}
        </svg>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-around', marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.04)' }}>
        {[
          { val: `${last}h`, lbl: 'Last', color: sleepColor },
          { val: `${avg.toFixed(1)}h`, lbl: 'Avg', color: 'var(--purple)' },
          { val: '7h', lbl: 'Target', color: 'var(--green)' },
        ].map((s, i) => (
          <div key={i} style={{ textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 700, color: s.color }}>{s.val}</div>
            <div style={{ fontSize: 10, color: 'var(--text3)', marginTop: 2 }}>{s.lbl}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MiniTag({ color, bg, border, children }) {
  return (
    <span style={{
      fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 700,
      padding: '2px 5px', borderRadius: 4, letterSpacing: 0.3,
      color, background: bg, border: `1px solid ${border}`
    }}>{children}</span>
  );
}

function SectionTitle({ children }) {
  return (
    <div style={{
      fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 600,
      color: 'var(--text2)', letterSpacing: 1.5,
      marginBottom: 12, textTransform: 'uppercase'
    }}>{children}</div>
  );
}
