// JC-408 review round 1: PasteSheet onSave behavior + join sheet after leaderboard unlock (mock data only).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { applyPastedPicks } from '../src/screens/picks/pasteSave';
import type { Game, PickMap } from '../src/picks/core';

let pass = 0, fail = 0;
const t = async (name: string, fn: () => any) => {
  try { await fn(); pass++; console.log('  ✓', name); }
  catch (e: any) { fail++; console.log('  ✗', name, '\n     ', e?.stack || e?.message || e); }
};
const root = path.resolve(__dirname, '..');

const NOW = Date.UTC(2026, 9, 11, 17, 0, 0);
const H = 3600_000;
const team = (abbr: string) => ({ abbr, short: abbr, name: abbr, logo: '', record: '' });
const game = (id: string, kickoff: number, state: Game['state']): Game => ({
  id, week: 5, kickoff, state, home: team('HOM'), away: team('AWY'), neutral: false,
} as Game);

const allGames: Record<string, Game> = {
  future: game('future', NOW + 24 * H, 'pre'),
  past: game('past', NOW - 24 * H, 'post'),
  liveNow: game('liveNow', NOW - H, 'in'),
  sameTeam: game('sameTeam', NOW - 24 * H, 'post'),
  otherTeam: game('otherTeam', NOW - 24 * H, 'post'),
};

(async () => {
  console.log('JC-408 R1: pasted-pick save + join sheet after unlock');

  await t('pasted pick for an unstarted game stays live (not marked backfilled)', () => {
    const r = applyPastedPicks({}, [{ gameId: 'future', team: 'HOM', week: 5 }], allGames, NOW);
    assert.equal(r.picks.future.src, 'live');
    assert.equal(r.picks.future.team, 'HOM');
    assert.equal(r.kept, 0);
  });

  await t('pasted pick for a started (final or in-progress) game is saved as paste', () => {
    const r = applyPastedPicks({}, [
      { gameId: 'past', team: 'AWY', week: 5 },
      { gameId: 'liveNow', team: 'HOM', week: 5 },
    ], allGames, NOW);
    assert.equal(r.picks.past.src, 'paste');
    assert.equal(r.picks.liveNow.src, 'paste');
  });

  await t('pasted pick for an unknown game is skipped', () => {
    const r = applyPastedPicks({}, [{ gameId: 'ghost', team: 'HOM', week: 5 }], allGames, NOW);
    assert.equal(r.picks.ghost, undefined);
    assert.deepEqual(Object.keys(r.picks), []);
  });

  await t('existing in-app pick for a different team is kept; same team is re-saved by game state', () => {
    const cur: PickMap = {
      otherTeam: { team: 'HOM', week: 5, at: 1, src: 'live' },
      sameTeam: { team: 'AWY', week: 5, at: 1, src: 'live' },
    };
    const r = applyPastedPicks(cur, [
      { gameId: 'otherTeam', team: 'AWY', week: 5 },
      { gameId: 'sameTeam', team: 'AWY', week: 5 },
    ], allGames, NOW);
    assert.equal(r.kept, 1);
    assert.deepEqual(r.picks.otherTeam, cur.otherTeam);
    assert.equal(r.picks.sameTeam.src, 'paste');
    assert.equal(cur.sameTeam.src, 'live', 'input map is not mutated');
  });

  await t('Picks.tsx PasteSheet onSave uses applyPastedPicks', () => {
    const s = fs.readFileSync(path.join(root, 'src/screens/Picks.tsx'), 'utf8');
    assert.ok(s.includes('applyPastedPicks(picksRef.current, res.matched, allGames)'));
    assert.ok(!s.includes("if (next[m.gameId]?.src === 'live') { kept++; continue; }"));
  });

  await t('leaderboard unlock opens the join sheet when this phone has not joined', () => {
    const s = fs.readFileSync(path.join(root, 'src/screens/Picks.tsx'), 'utf8');
    const start = s.indexOf('const onUnlockBoard');
    assert.ok(start >= 0);
    const body = s.slice(start, s.indexOf("return 'ok' as const;", start));
    assert.ok(body.includes("if (!lbMe) setSheet('join');"), 'onUnlockBoard should open join sheet when !lbMe');
  });

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
