// JC-408 review round 1: pure helper for saving picks pasted from Notes, restored to the exact pre-split behavior.
// - Unknown games (not in the loaded schedule) are skipped.
// - An existing in-app ('live') pick for a DIFFERENT team is kept.
// - Otherwise the pick is saved as 'paste' only if the game has started; before kickoff it stays 'live'
//   (non-'live' sources count as ✱ backfilled in core.ts).
import { Game, PickMap, started } from '../../picks/core';

export type PastedMatch = { gameId: string; team: string; week: number };

export function applyPastedPicks(
  current: PickMap,
  matched: PastedMatch[],
  allGames: Record<string, Game>,
  now = Date.now(),
): { picks: PickMap; kept: number } {
  const next = { ...current }; let kept = 0;
  for (const m of matched) {
    const g = allGames[m.gameId]; if (!g) continue;
    if (next[m.gameId]?.src === 'live' && next[m.gameId].team !== m.team) { kept++; continue; }
    next[m.gameId] = { team: m.team, week: m.week, at: now, src: started(g, now) ? 'paste' : 'live' };
  }
  return { picks: next, kept };
}
