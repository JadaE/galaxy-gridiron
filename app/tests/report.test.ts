// Week report card: named bench swap. Mock player names and 1000… IDs only.
// Run: npx tsx --require ./tests/rn-shim.cjs tests/report.test.ts
import assert from 'node:assert/strict';
import { Bundle } from '../src/model';
import { weekReport, benchSwapText, bestSingleSwap, MissedSwap } from '../src/report';

let pass = 0, fail = 0;
const t = async (n: string, f: () => any) => { try { await f(); pass++; console.log('  ✓', n); } catch (e: any) { fail++; console.log('  ✗', n, '\n     ', e.message); } };

function reportBundle(opts?: { wrenPts?: number; pikePts?: number; pinePts?: number; elmPts?: number; extraBench?: Record<string, { n: string; p: string; pts: number }> }): Bundle {
  const wrenPts = opts?.wrenPts ?? 35.1;
  const pikePts = opts?.pikePts ?? 10.9;
  const pinePts = opts?.pinePts ?? 12;
  const elmPts = opts?.elmPts ?? 8;
  const slots = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'K', 'DEF'];
  const players: Record<string, { n: string; p: string }> = {
    '10001': { n: 'Quinn Birch', p: 'QB' },
    '10002': { n: 'Reese Maple', p: 'RB' },
    '10003': { n: 'Shawn Pine', p: 'WR' },
    '10004': { n: 'Taylor Elm', p: 'TE' },
    '10005': { n: 'Jordan Pike', p: 'TE' },
    '10006': { n: 'Casey Stone', p: 'K' },
    '10007': { n: 'Oak D', p: 'DEF' },
    '10008': { n: 'River Wren', p: 'WR' },
  };
  const starterPts = [20, 15, pinePts, elmPts, pikePts, 5, 8];
  const starters = ['10001', '10002', '10003', '10004', '10005', '10006', '10007'];
  const points: Record<string, number> = {
    '10001': 20, '10002': 15, '10003': pinePts, '10004': elmPts,
    '10005': pikePts, '10006': 5, '10007': 8, '10008': wrenPts,
  };
  for (const [id, row] of Object.entries(opts?.extraBench || {})) {
    players[id] = { n: row.n, p: row.p };
    points[id] = row.pts;
  }
  const total = starterPts.reduce((s, x) => s + x, 0);
  const roster = Object.keys(players);
  const me: any = {
    rid: 1001, ownerId: '1000', name: 'Kida', display: 'kida',
    wins: 4, losses: 8, ties: 0, pf: 1420, pa: 0, ppts: 0, rank: 9, pfRank: 9,
    players: roster, starters, reserve: [],
  };
  const them: any = { ...me, rid: 1002, name: 'Micah', display: 'micah', starters: [], players: [] };
  return {
    slots, players, si: 0, me, isPast: false, league: { settings: {} },
    practice: {}, games: null, allowed: {}, week: 12, lastScored: 12,
    season: '2026', userId: '1000', state: {}, proj: {}, season_: {},
    teams: [me, them], byRid: { 1001: me, 1002: them },
    weekly: {
      12: [
        { roster_id: 1001, matchup_id: 1, points: total, starters, starters_points: starterPts, players_points: points, players: roster },
        { roster_id: 1002, matchup_id: 1, points: 70, starters: [], starters_points: [], players_points: {}, players: [] },
      ],
    },
    playoffStart: 15, playoffTeams: 6,
  } as any;
}

(async () => {
  console.log('Report card bench swap');

  await t('names the biggest legal swap with slot and both scores', () => {
    const b = reportBundle();
    const r = weekReport(b, 12, null);
    assert.ok(r, 'expected a report');
    const note = r!.notes.find(n => n.includes('left') && n.includes('bench'));
    assert.ok(note, r!.notes.join(' | '));
    // Full optimal lineup is a chain (27.1); the named line is the biggest single legal swap (24.2).
    assert.equal(r!.benchLeft.toFixed(1), '27.1');
    assert.match(note!, /You left 27\.1 pts on your bench: River Wren \(35\.1\) in FLEX over Jordan Pike \(10\.9\) would have added 24\.2/);
    assert.equal(r!.missed?.slot, 'FLEX');
    assert.equal(r!.missed?.benchId, '10008');
    assert.equal(r!.missed?.starterId, '10005');
  });

  await t('benchSwapText matches the report-card format', () => {
    const b = reportBundle();
    const missed: MissedSwap = { benchId: '10008', starterId: '10005', slot: 'FLEX', benchPts: 35.1, starterPts: 10.9, gain: 24.2 };
    assert.equal(benchSwapText(b, missed), 'River Wren (35.1) in FLEX over Jordan Pike (10.9) would have added 24.2');
  });

  await t('a backup QB is not offered as a FLEX swap even with a huge score', () => {
    const b = reportBundle({ extraBench: { '10009': { n: 'Alex Cedar', p: 'QB', pts: 40 } } });
    const swap = bestSingleSwap(b, b.me.starters, [20, 15, 12, 8, 10.9, 5, 8], {
      '10001': 20, '10002': 15, '10003': 12, '10004': 8, '10005': 10.9, '10006': 5, '10007': 8,
      '10008': 35.1, '10009': 40,
    }, Object.keys(b.players));
    assert.ok(swap);
    assert.equal(swap!.benchId, '10008', 'Wren still wins; the backup QB cannot take FLEX');
    assert.equal(swap!.slot, 'FLEX');
    const r = weekReport(b, 12, null);
    assert.match(r!.notes.join(' '), /River Wren \(35\.1\) in FLEX over Jordan Pike/);
    assert.ok(!r!.notes.join(' ').includes('Alex Cedar'));
  });

  await t('falls back to the old wording when no single legal swap clears 2 points', () => {
    // Wren scores only 1.0 more than Pike — under the 2-pt mention bar — but
    // leave a 1.0 lineup gap so the fallback can name the bench player.
    // Shawn at WR already outscores Wren, so the only legal upgrade is FLEX over Pike (+1.0).
    const b = reportBundle({ wrenPts: 11.9, pikePts: 10.9, pinePts: 20, elmPts: 15 });
    const swap = bestSingleSwap(b, b.me.starters, [20, 15, 20, 15, 10.9, 5, 8], {
      '10001': 20, '10002': 15, '10003': 20, '10004': 15, '10005': 10.9, '10006': 5, '10007': 8, '10008': 11.9,
    }, Object.keys(b.players));
    assert.equal(swap, null);
    const r = weekReport(b, 12, null);
    assert.ok(r);
    assert.equal(r!.benchLeft.toFixed(1), '1.0');
    const note = r!.notes.find(n => n.includes('left') && n.includes('bench')) || '';
    assert.match(note, /River Wren would have added 1\.0/);
    assert.ok(!note.includes(' in FLEX over '), note);
  });

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
