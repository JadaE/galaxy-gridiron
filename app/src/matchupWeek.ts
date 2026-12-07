// Opening week for the Matchup screen. A report-card tap requests a past week;
// otherwise fall back to a web ?week= param, then the current week.
// Untrusted values (?week=) must be a positive integer and are clamped to 1..current/lastScored.

const WEEK_RE = /^[1-9]\d*$/;

/** A positive integer week, else 0 (treated as missing). Optional max clamps to 1..max. */
export function parseWeek(n: unknown, maxWeek?: number): number {
  let raw: string;
  if (typeof n === 'number') {
    if (!Number.isInteger(n) || n < 1 || !Number.isSafeInteger(n)) return 0;
    raw = String(n);
  } else if (typeof n === 'string') {
    raw = n.trim();
  } else {
    return 0;
  }
  if (!WEEK_RE.test(raw)) return 0;
  const v = Number(raw);
  if (!Number.isSafeInteger(v) || v < 1) return 0;
  const max = typeof maxWeek === 'number' && Number.isInteger(maxWeek) && maxWeek >= 1 ? maxWeek : 0;
  return max ? Math.min(v, max) : v;
}

/** Highest week the week strip / Matchup may open: current, or lastScored if that's later. */
export function matchupWeekRange(currentWeek: number, lastScored?: number | null): number {
  return Math.max(parseWeek(currentWeek) || 1, parseWeek(lastScored) || 0);
}

/** Tab-bar / live-CTA: no week. Report-card tap: that week. */
export function matchupWeekRequest(week?: number | null): number | null {
  const v = parseWeek(week);
  return v || null;
}

/** Preferred week when Matchup mounts: requested, then URL, then current. Out-of-range values clamp. */
export function initialMatchupWeek(
  requestedWeek: unknown,
  urlWeek: unknown,
  currentWeek: number,
  lastScored?: number | null,
): number {
  const max = matchupWeekRange(currentWeek, lastScored);
  return parseWeek(requestedWeek, max) || parseWeek(urlWeek, max) || (parseWeek(currentWeek) || max);
}

/** One-shot: after Matchup applies a teaser week, or the league changes, do not reuse it. */
export function consumeMatchupWeekRequest(_applied?: number | null): null {
  return null;
}

/** ESPN 25s live poll: only the current unscored week, and only when a matchup exists. */
export function shouldPollLiveGames(opts: {
  hasMatchup: boolean;
  week: number;
  currentWeek: number;
  scored: boolean;
}): boolean {
  if (!opts.hasMatchup || opts.scored) return false;
  return opts.week === opts.currentWeek;
}
