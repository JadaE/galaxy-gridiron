// Opening week for the Matchup screen. A report-card tap requests a past week;
// otherwise fall back to a web ?week= param, then the current week.

/** A finite week number >= 1, else 0 (treated as missing). */
export function parseWeek(n: unknown): number {
  const v = Number(n);
  return Number.isFinite(v) && v >= 1 ? v : 0;
}

/** Tab-bar / live-CTA: no week. Report-card tap: that week. */
export function matchupWeekRequest(week?: number | null): number | null {
  const v = parseWeek(week);
  return v || null;
}

/** Preferred week when Matchup mounts: requested, then URL, then current. */
export function initialMatchupWeek(
  requestedWeek: number | null | undefined,
  urlWeek: number | null | undefined,
  currentWeek: number,
): number {
  return parseWeek(requestedWeek) || parseWeek(urlWeek) || currentWeek;
}
