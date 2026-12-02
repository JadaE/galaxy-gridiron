import { Bundle, elig, FLEX_ELIG, matchupFor, optimalLineup, pname, slotLabel } from './model';

export type PlayerLine = { id: string; slot: string; actual: number; proj: number | null; diff: number | null };
export type MissedSwap = {
  benchId: string;
  starterId: string;
  slot: string;
  benchPts: number;
  starterPts: number;
  gain: number;
};
export type Report = {
  week: number; grade: string; gradeColor: 'good' | 'ok' | 'bad'; total: number; projTotal: number | null; optimal: number; benchLeft: number;
  median: number; high: number; rankThisWeek: number; teams: number; won: boolean | null; oppPts: number | null;
  lines: PlayerLine[]; best: PlayerLine | null; worst: PlayerLine | null; missed: MissedSwap | null; notes: string[];
};

/** Named "left on bench" line, e.g. "River Wren (35.1) in FLEX over Jordan Pike (10.9) would have added 24.2". */
export function benchSwapText(b: Bundle, missed: MissedSwap): string {
  const slot = slotLabel(missed.slot) || missed.slot || 'a slot';
  const starter = missed.starterId && missed.starterId !== '0' ? pname(b, missed.starterId) : 'an empty slot';
  return `${pname(b, missed.benchId)} (${missed.benchPts.toFixed(1)}) in ${slot} over ${starter} (${missed.starterPts.toFixed(1)}) would have added ${missed.gain.toFixed(1)}`;
}

/**
 * Biggest single legal one-for-one swap (bench player into a slot they are
 * eligible for, replacing that starter). If the optimal lineup is a chain of
 * moves, this still reports the largest single swap rather than inventing a
 * multi-step story.
 */
export function bestSingleSwap(
  b: Bundle,
  starters: string[],
  starterPts: number[],
  points: Record<string, number>,
  rosterIds?: string[],
): MissedSwap | null {
  const ids = rosterIds && rosterIds.length ? rosterIds : Object.keys(points);
  const starterSet = new Set(starters);
  let best: MissedSwap | null = null;
  for (const benchId of ids) {
    if (!benchId || benchId === '0' || starterSet.has(benchId)) continue;
    const benchPts = points[benchId] || 0;
    const poss = elig(b, benchId);
    starters.forEach((starterId, i) => {
      const slot = b.slots[i] || '';
      const el = FLEX_ELIG[slot] || [slot];
      if (!poss.some(p => el.includes(p))) return;
      const sPts = starterPts[i] || 0;
      const gain = benchPts - sPts;
      if (gain > 2 && (!best || gain > best.gain)) {
        best = { benchId, starterId: starterId || '0', slot, benchPts, starterPts: sPts, gain };
      }
    });
  }
  return best;
}

const clamp = (x: number) => Math.max(-1, Math.min(1, x));

export function weekReport(b: Bundle, w: number, projW: Record<string, number[]> | null): Report | null {
  const m = matchupFor(b, w);
  const arr = b.weekly[w] || [];
  if (!m || !arr.length || arr.every(x => !x.points)) return null;
  const pp: Record<string, number> = m.me.playersPoints || {};
  const pj = (id: string) => (projW && projW[id] ? projW[id][b.si] : null);
  const lines: PlayerLine[] = m.me.starters.map((id, i) => {
    const proj = id && id !== '0' ? pj(id) : null;
    const actual = m.me.sp[i] || 0;
    return { id, slot: b.slots[i] || '', actual, proj, diff: proj == null ? null : actual - proj };
  });
  const total = m.me.points;
  const projTotal = projW ? lines.reduce((s, l) => s + (l.proj || 0), 0) : null;
  const rosterIds = Object.keys(pp);
  const opt = optimalLineup(b, rosterIds, id => pp[id] || 0, true);
  const optimal = Math.max(total, opt.reduce((s, o) => s + o.v, 0));
  const benchLeft = optimal - total;
  const pts = arr.map(x => x.points || 0).sort((a, c) => a - c);
  const median = pts.length % 2 ? pts[(pts.length - 1) / 2] : (pts[pts.length / 2 - 1] + pts[pts.length / 2]) / 2;
  const high = pts[pts.length - 1];
  const rankThisWeek = pts.filter(p => p > total).length + 1;
  const eff = optimal ? total / optimal : 1;
  const score = 0.5 * clamp((total - median) / (0.25 * median || 1)) + 0.3 * clamp((eff - 0.85) / 0.15) + 0.2 * (projTotal ? clamp((total / projTotal - 1) / 0.2) : 0);
  const grade = score >= 0.75 ? 'A+' : score >= 0.55 ? 'A' : score >= 0.4 ? 'B+' : score >= 0.25 ? 'B' : score >= 0.1 ? 'C+' : score >= -0.05 ? 'C' : score >= -0.25 ? 'D' : 'F';
  const withProj = lines.filter(l => l.diff != null && l.id && l.id !== '0');
  const best = withProj.length ? withProj.reduce((a, c) => (c.diff! > a.diff! ? c : a)) : null;
  const worst = withProj.length ? withProj.reduce((a, c) => (c.diff! < a.diff! ? c : a)) : null;
  // Biggest single legal one-for-one swap. If none clears the 2-pt bar but
  // the optimal lineup still beats the starters, fall back to naming the
  // bench player without a slot (old wording).
  let missed: Report['missed'] = bestSingleSwap(b, m.me.starters, m.me.sp, pp, rosterIds);
  let swapNote = missed ? benchSwapText(b, missed) : '';
  if (!swapNote && benchLeft > 0.5) {
    const starterSet = new Set(m.me.starters);
    const fromOpt = opt.filter(o => o.id && !starterSet.has(o.id)).sort((a, c) => c.v - a.v)[0];
    if (fromOpt && fromOpt.id) {
      const gain = benchLeft;
      swapNote = `${pname(b, fromOpt.id)} would have added ${gain.toFixed(1)}`;
      missed = { benchId: fromOpt.id, starterId: '', slot: fromOpt.slot, benchPts: fromOpt.v, starterPts: 0, gain };
    }
  }
  const notes: string[] = [];
  notes.push(`${total.toFixed(1)} pts was ${rankThisWeek === 1 ? 'the top score' : `#${rankThisWeek} of ${arr.length}`} this week (median ${median.toFixed(1)}).`);
  if (benchLeft > 0.5) notes.push(`You left ${benchLeft.toFixed(1)} pts on your bench${swapNote ? `: ${swapNote}` : ''}.`);
  else notes.push('You started your best possible lineup. 👏');
  return { week: w, grade, gradeColor: score >= 0.25 ? 'good' : score >= -0.05 ? 'ok' : 'bad', total, projTotal, optimal, benchLeft, median, high, rankThisWeek, teams: arr.length, won: m.opp ? total > m.opp.points : null, oppPts: m.opp?.points ?? null, lines, best, worst, missed, notes };
}
