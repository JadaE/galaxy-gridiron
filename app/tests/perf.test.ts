// JC-407: startup & performance UX bundle tests (mock data only).
// Run: npx tsx --require ./tests/rn-shim.cjs tests/perf.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CACHE_CHUNK_SIZE,
  _resetApiCacheForTests,
  getJSON,
  readCache,
  writeCache,
} from '../src/api';
import { loadBundle, type Bundle } from '../src/model';
import { createLivePoller, type AppStateLike } from '../src/useLivePoll';
import {
  _clearPlayoffRaceCache,
  cachedPlayoffRace,
  peekPlayoffRaceCache,
  playoffRace,
  playoffRaceCacheKey,
  type RaceInput,
  type RaceTeam,
} from '../src/playoffRace';
import { scheduleDeferred } from '../src/defer';

let pass = 0, fail = 0;
const t = async (name: string, fn: () => any) => {
  try { await fn(); pass++; console.log('  ✓', name); }
  catch (e: any) { fail++; console.log('  ✗', name, '\n     ', e?.stack || e?.message || e); }
};
const src = (rel: string) => fs.readFileSync(__dirname + '/../' + rel, 'utf8');

// In-memory AsyncStorage backing store for deterministic tests
const store = new Map<string, string>();
let failNextSetItem: Error | null = null;
(AsyncStorage as any).getItem = async (k: string) => (store.has(k) ? store.get(k)! : null);
(AsyncStorage as any).setItem = async (k: string, v: string) => {
  if (failNextSetItem) { const e = failNextSetItem; failNextSetItem = null; throw e; }
  store.set(k, v);
};
(AsyncStorage as any).removeItem = async (k: string) => { store.delete(k); };

const origFetch = globalThis.fetch;
const origWarn = console.warn;

function makeDeferred<T = any>() {
  let resolve!: (v: T) => void;
  let reject!: (e: any) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function jsonResp(body: any, ok = true, status = 200): any {
  return { ok, status, json: async () => body, text: async () => JSON.stringify(body) };
}

function make12TeamRace(nGames: number): RaceInput {
  const teams: RaceTeam[] = Array.from({ length: 12 }, (_, i) => ({
    rid: i + 1,
    wins: 6 + (i % 4),
    losses: 6 - (i % 4),
    ties: 0,
    pf: 1200 + i * 15.5,
  }));
  const games: { a: number; b: number }[] = [];
  for (let g = 0; g < nGames; g++) {
    const a = ((g * 2) % 12) + 1;
    const b = ((g * 2 + 1 + Math.floor(g / 6)) % 12) + 1;
    games.push({ a, b: a === b ? ((b % 12) + 1) : b });
  }
  return {
    teams,
    playoffTeams: 6,
    playoffStart: 15,
    lastScored: 12,
    week: 13,
    playoffSeedType: 0,
    games,
    weeksLeft: Math.ceil(nGames / 6),
  };
}

(async () => {
  console.log('JC-407: startup & performance UX bundle');

  // ---------- M1: getJSON in-flight de-dupe ----------
  await t('M1: concurrent getJSON calls share one fetch', async () => {
    store.clear();
    _resetApiCacheForTests();
    let calls = 0;
    const gate = makeDeferred<any>();
    globalThis.fetch = (async () => { calls++; return gate.promise; }) as any;
    try {
      const p1 = getJSON('https://mock.local/dedupe', 60_000, { key: 'dedupe_1' });
      const p2 = getJSON('https://mock.local/dedupe', 60_000, { key: 'dedupe_1' });
      const p3 = getJSON('https://mock.local/dedupe', 60_000, { key: 'dedupe_1' });
      gate.resolve(jsonResp({ ok: 42 }));
      const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
      assert.equal(calls, 1);
      assert.deepEqual(r1, { ok: 42 });
      assert.deepEqual(r2, { ok: 42 });
      assert.deepEqual(r3, { ok: 42 });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await t('M1: failed in-flight getJSON cleans up and does not poison subsequent calls', async () => {
    store.clear();
    _resetApiCacheForTests();
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      if (calls === 1) throw new Error('network down');
      return jsonResp({ recovered: true });
    }) as any;
    try {
      const [e1, e2] = await Promise.allSettled([
        getJSON('https://mock.local/fail', 60_000, { key: 'fail_1' }),
        getJSON('https://mock.local/fail', 60_000, { key: 'fail_1' }),
      ]);
      assert.equal(calls, 1);
      assert.equal(e1.status, 'rejected');
      assert.equal(e2.status, 'rejected');
      const ok = await getJSON('https://mock.local/fail', 60_000, { key: 'fail_1' });
      assert.equal(calls, 2);
      assert.deepEqual(ok, { recovered: true });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  // ---------- M2: Chunked AsyncStorage cache + dev error logging ----------
  await t('M2: small blobs write directly; large blobs split into manifest + chunks under threshold', async () => {
    store.clear();
    _resetApiCacheForTests();

    await writeCache('small_key', { a: 1 }, true);
    assert.ok(store.has('gg:small_key'));
    assert.ok(!store.has('gg:small_key:c:0'));

    // Build a realistic slim-players-like payload > CACHE_CHUNK_SIZE
    const bigPlayers: Record<string, any> = {};
    for (let i = 0; i < 3200; i++) {
      bigPlayers[String(1000 + i)] = { n: `Mock Player ${i}`, p: 'WR', t: 'KC', a: 25, x: 3, r: 1, d: 1 };
    }
    await writeCache('players_big', bigPlayers, true);
    const manifestRaw = store.get('gg:players_big');
    assert.ok(manifestRaw);
    const manifest = JSON.parse(manifestRaw);
    assert.equal(manifest.__chunked, 1);
    assert.ok(manifest.n >= 2, `expected >= 2 chunks, got ${manifest.n}`);
    for (let i = 0; i < manifest.n; i++) {
      const chunk = store.get(`gg:players_big:c:${i}`);
      assert.ok(typeof chunk === 'string' && chunk.length > 0 && chunk.length <= CACHE_CHUNK_SIZE);
    }

    // Clear in-memory cache and read back from AsyncStorage chunks
    _resetApiCacheForTests();
    const got = await readCache('players_big');
    assert.ok(got);
    assert.equal(Object.keys(got!.v).length, 3200);
    assert.equal(got!.v['1000'].n, 'Mock Player 0');
    assert.equal(got!.v['4199'].n, 'Mock Player 3199');
  });

  await t('M2: missing or corrupt chunk falls back cleanly to cache miss', async () => {
    store.clear();
    _resetApiCacheForTests();
    const payload = { blob: 'x'.repeat(500) };
    await writeCache('chunked_test', payload, true, 120);
    const manifest = JSON.parse(store.get('gg:chunked_test')!);
    assert.ok(manifest.__chunked === 1 && manifest.n >= 4);

    // Delete middle chunk -> cache miss
    store.delete('gg:chunked_test:c:1');
    _resetApiCacheForTests();
    assert.equal(await readCache('chunked_test'), null);

    // Re-write and corrupt a chunk -> cache miss
    await writeCache('chunked_test', payload, true, 120);
    store.set('gg:chunked_test:c:0', '{broken json');
    _resetApiCacheForTests();
    assert.equal(await readCache('chunked_test'), null);
  });

  await t('M2: writeCache logs errors in __DEV__ mode and stays silent when __DEV__ is false', async () => {
    store.clear();
    _resetApiCacheForTests();
    const warns: any[] = [];
    console.warn = (...args: any[]) => { warns.push(args); };
    const prevDev = (globalThis as any).__DEV__;
    try {
      (globalThis as any).__DEV__ = true;
      failNextSetItem = new Error('SQLite full');
      await writeCache('err_dev', { x: 1 }, true);
      assert.equal(warns.length, 1);
      assert.match(String(warns[0][0]), /cache write failed/);

      (globalThis as any).__DEV__ = false;
      failNextSetItem = new Error('SQLite full');
      await writeCache('err_prod', { x: 1 }, true);
      assert.equal(warns.length, 1);
    } finally {
      (globalThis as any).__DEV__ = prevDev;
      console.warn = origWarn;
    }
  });

  // ---------- M3: Shared useLivePoll hook / createLivePoller ----------
  await t('M3: createLivePoller pauses on background, resumes with immediate tick on active, prevents overlap, cleans up', async () => {
    let listener: ((s: any) => void) | null = null;
    let removed = false;
    const fakeAppState: AppStateLike = {
      currentState: 'active',
      addEventListener: (_t, fn) => { listener = fn; return { remove: () => { removed = true; } }; },
    };
    let intervalCb: (() => void) | null = null;
    let cleared = 0;
    const setIv = (cb: () => void) => { intervalCb = cb; return 1; };
    const clearIv = () => { intervalCb = null; cleared++; };

    let ticks = 0;
    let gate = makeDeferred<void>();
    const poller = createLivePoller({
      fn: async () => { ticks++; await gate.promise; },
      ms: 25_000,
      appState: fakeAppState,
      setIntervalFn: setIv,
      clearIntervalFn: clearIv,
    });

    assert.ok(intervalCb, 'interval started when active');
    // Fire tick 1 (in flight)
    intervalCb!();
    assert.equal(ticks, 1);
    // Fire again while tick 1 is still in flight -> skipped
    intervalCb!();
    assert.equal(ticks, 1);
    // Settle tick 1
    gate.resolve();
    await new Promise(r => setTimeout(r, 0));

    // Background pauses interval
    listener!('background');
    assert.equal(intervalCb, null);
    assert.equal(cleared, 1);

    // Return to active triggers immediate tick and restarts interval
    gate = makeDeferred<void>();
    listener!('active');
    assert.equal(ticks, 2);
    assert.ok(intervalCb, 'interval restarted on active');
    gate.resolve();
    await new Promise(r => setTimeout(r, 0));

    // Stop cleans up interval and AppState subscription
    poller.stop();
    assert.equal(intervalCb, null);
    assert.equal(removed, true);
  });

  await t('M3: Live, Matchup, Picks, and PlayerSheet all wire useLivePoll', () => {
    for (const f of ['src/screens/Live.tsx', 'src/screens/Matchup.tsx', 'src/screens/Picks.tsx', 'src/screens/PlayerSheet.tsx']) {
      const code = src(f);
      assert.match(code, /useLivePoll/, `${f} should use useLivePoll`);
    }
  });

  // ---------- H1: Progressive loadBundle + parallel stage 2 ----------
  await t('H1: loadBundle fires onStage1 before stage 2 finishes and runs independent stage 2 calls in parallel', async () => {
    store.clear();
    _resetApiCacheForTests();
    const stage2Gates = {
      wk1Matchup: makeDeferred<any>(),
      wk2Matchup: makeDeferred<any>(),
      tx: makeDeferred<any>(),
      trending: makeDeferred<any>(),
      fc: makeDeferred<any>(),
      wkFull: makeDeferred<any>(),
      prior: makeDeferred<any>(),
    };
    const stage2Started = new Set<string>();

    globalThis.fetch = (async (url: string) => {
      if (url.includes('/state/nfl')) return jsonResp({ season: '2026', week: 3, display_week: 2, leg: 2 });
      if (url.includes('/league/L1/users')) return jsonResp([{ user_id: 'U1', display_name: 'MockUser' }, { user_id: 'U2', display_name: 'MockOpp' }]);
      if (url.includes('/league/L1/rosters')) return jsonResp([
        { roster_id: 1, owner_id: 'U1', players: ['1001'], starters: ['1001'], reserve: [], settings: { wins: 2, losses: 0, fpts: 240, fpts_against: 200 } },
        { roster_id: 2, owner_id: 'U2', players: ['1002'], starters: ['1002'], reserve: [], settings: { wins: 0, losses: 2, fpts: 200, fpts_against: 240 } },
      ]);
      if (url.includes('/league/L1/matchups/3')) return jsonResp([{ roster_id: 1, matchup_id: 1, points: 100, starters: ['1001'] }, { roster_id: 2, matchup_id: 1, points: 90, starters: ['1002'] }]);
      if (url.includes('/league/L1/matchups/2')) return jsonResp([{ roster_id: 1, matchup_id: 1, points: 120, starters: ['1001'] }, { roster_id: 2, matchup_id: 1, points: 110, starters: ['1002'] }]);
      if (url.includes('/league/L1/matchups/1')) { stage2Started.add('wk1Matchup'); return stage2Gates.wk1Matchup.promise; }
      if (url.includes('/league/L1/transactions/')) { stage2Started.add('tx'); return stage2Gates.tx.promise; }
      if (url.includes('/league/L1')) return jsonResp({ league_id: 'L1', name: 'Mock League', season: '2026', status: 'in_season', total_rosters: 2, roster_positions: ['QB', 'BN'], scoring_settings: { rec: 1 }, settings: { last_scored_leg: 2, leg: 2, playoff_week_start: 15, playoff_teams: 2 } });
      if (url.includes('/players/nfl/trending/add')) { stage2Started.add('trending'); return stage2Gates.trending.promise; }
      if (url.includes('/players/nfl')) return jsonResp({ '1001': { first_name: 'Mock', last_name: 'QB', position: 'QB', fantasy_positions: ['QB'], team: 'KC', active: true }, '1002': { first_name: 'Mock', last_name: 'WR', position: 'WR', fantasy_positions: ['WR'], team: 'BUF', active: true } });
      if (url.includes('/projections/nfl/')) return jsonResp([{ player_id: '1001', stats: { pts_ppr: 22.5, gp: 1 } }]);
      if (url.includes('/schedule/nfl/')) return jsonResp([{ week: 3, home: 'KC', away: 'BUF' }]);
      if (url.includes('/stats/nfl/2026/')) { stage2Started.add('wkFull'); return stage2Gates.wkFull.promise; }
      if (url.includes('/stats/nfl/2025') || url.includes('/stats/nfl/2024')) { stage2Started.add('prior'); return stage2Gates.prior.promise; }
      if (url.includes('/stats/nfl/2026')) return jsonResp([{ player_id: '1001', stats: { pts_ppr: 45, pts_half_ppr: 45, pts_std: 45, gp: 2 } }]);
      if (url.includes('fantasycalc')) { stage2Started.add('fc'); return stage2Gates.fc.promise; }
      if (url.includes('espn.com')) return jsonResp({ events: [] });
      return jsonResp({});
    }) as any;

    try {
      let stage1Bundle: Bundle | null = null;
      const fullPromise = loadBundle('L1', 'U1', false, {
        onStage1: b => { stage1Bundle = b; },
      });

      // Wait a few ticks for Stage 1 to fire while Stage 2 is still gated
      for (let i = 0; i < 20 && !stage1Bundle; i++) await new Promise(r => setTimeout(r, 5));
      assert.ok(stage1Bundle, 'onStage1 should fire while stage 2 is still pending');
      assert.equal(stage1Bundle!.loadingMore, true);
      assert.ok(stage1Bundle!.weekly[3]?.length === 2, 'current week matchup ready in stage 1');
      assert.ok(stage1Bundle!.weekly[2]?.length === 2, 'lastScored matchup ready in stage 1');
      assert.equal(stage1Bundle!.weekly[1], undefined, 'older week streams in stage 2');
      assert.deepEqual(stage1Bundle!.tx, []);
      assert.deepEqual(stage1Bundle!.trending, []);

      // Wait a tick and verify ALL independent Stage 2 calls started in parallel before any resolved
      await new Promise(r => setTimeout(r, 10));
      for (const k of ['wk1Matchup', 'tx', 'trending', 'fc', 'wkFull', 'prior']) {
        assert.ok(stage2Started.has(k), `expected stage 2 call ${k} to have started in parallel`);
      }

      // Now resolve Stage 2 gates
      stage2Gates.wk1Matchup.resolve(jsonResp([{ roster_id: 1, matchup_id: 1, points: 115, starters: ['1001'] }]));
      stage2Gates.tx.resolve(jsonResp([{ transaction_id: 'tx1', type: 'waiver', created: 1000, status_updated: 2000, roster_ids: [1] }]));
      stage2Gates.trending.resolve(jsonResp([{ player_id: '1001', count: 500 }]));
      stage2Gates.fc.resolve(jsonResp([{ player: { sleeperId: '1001' }, value: 4500 }]));
      stage2Gates.wkFull.resolve(jsonResp([{ player_id: '1001', stats: { pts_ppr: 22, gp: 1, off_snp: 60, tm_off_snp: 65 }, team: 'KC' }]));
      stage2Gates.prior.resolve(jsonResp([{ player_id: '1001', stats: { pts_ppr: 340, gp: 17 } }]));

      const finalBundle = await fullPromise;
      assert.equal(finalBundle.loadingMore, false);
      assert.equal(finalBundle.weekly[1]?.length, 1);
      assert.equal(finalBundle.tx.length, 3); // legs 1..3
      assert.equal(finalBundle.trending.length, 1);
      assert.equal(finalBundle.fc?.['1001'], 4500);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  // ---------- H2: Playoff race deferral, deterministic cache, and timing benchmark ----------
  await t('H2: playoffRaceCacheKey is order-independent and cachedPlayoffRace returns cached hits', () => {
    _clearPlayoffRaceCache();
    const base = make12TeamRace(6);
    const reordered: RaceInput = {
      ...base,
      teams: [...base.teams].reverse(),
      games: [...base.games].reverse().map(g => ({ a: g.b, b: g.a })),
    };
    assert.equal(playoffRaceCacheKey(base), playoffRaceCacheKey(reordered));
    assert.equal(peekPlayoffRaceCache(base), undefined);
    const r1 = cachedPlayoffRace(base);
    assert.equal(peekPlayoffRaceCache(reordered), r1);
    const r2 = cachedPlayoffRace(reordered);
    assert.equal(r1, r2);

    // Changing standings invalidates the key
    const changed: RaceInput = {
      ...base,
      teams: base.teams.map((tm, i) => (i === 0 ? { ...tm, wins: tm.wins + 1 } : tm)),
    };
    assert.notEqual(playoffRaceCacheKey(base), playoffRaceCacheKey(changed));
    assert.equal(peekPlayoffRaceCache(changed), undefined);
  });

  await t('H2: RN 0.88 stub throws on InteractionManager, and defer.ts never touches it', () => {
    const rn = require('./rn-stub.cjs');
    assert.throws(() => rn.InteractionManager, /removed from react-native core/);
    assert.doesNotMatch(src('src/defer.ts'), /react-native|InteractionManager\./);
    assert.doesNotMatch(src('src/defer.ts'), /\bRN\b/);
  });

  await t('H2: scheduleDeferred uses requestIdleCallback when available (and cancels it)', async () => {
    const g = globalThis as any;
    const prevRic = g.requestIdleCallback, prevCic = g.cancelIdleCallback;
    const queued = new Map<number, () => void>();
    let nextId = 1, cancelledIds: number[] = [];
    g.requestIdleCallback = (cb: () => void) => { const id = nextId++; queued.set(id, cb); return id; };
    g.cancelIdleCallback = (id: number) => { cancelledIds.push(id); queued.delete(id); };
    try {
      let ran = false;
      scheduleDeferred(() => { ran = true; });
      assert.equal(ran, false);
      assert.equal(queued.size, 1, 'scheduled via requestIdleCallback');
      for (const cb of [...queued.values()]) cb();
      assert.equal(ran, true);

      let ran2 = false;
      const cancel = scheduleDeferred(() => { ran2 = true; });
      cancel();
      assert.equal(cancelledIds.length, 1);
      for (const cb of [...queued.values()]) cb();
      await new Promise(r => setTimeout(r, 10));
      assert.equal(ran2, false, 'cancelled idle callback must not run');
    } finally {
      g.requestIdleCallback = prevRic;
      g.cancelIdleCallback = prevCic;
    }
  });

  await t('H2: scheduleDeferred falls back to setTimeout(0) without requestIdleCallback', async () => {
    const g = globalThis as any;
    const prevRic = g.requestIdleCallback;
    g.requestIdleCallback = undefined;
    try {
      let ran = false;
      scheduleDeferred(() => { ran = true; });
      assert.equal(ran, false);
      await new Promise(r => setTimeout(r, 20));
      assert.equal(ran, true);
      let ran2 = false;
      scheduleDeferred(() => { ran2 = true; })();
      await new Promise(r => setTimeout(r, 20));
      assert.equal(ran2, false);
    } finally {
      g.requestIdleCallback = prevRic;
    }
  });

  await t('H2: scheduleDeferred runs asynchronously and supports cancellation', async () => {
    let ran = false;
    const cancel = scheduleDeferred(() => { ran = true; });
    assert.equal(ran, false, 'should not run synchronously');
    cancel();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(ran, false, 'cancelled deferred callback should not run');

    let ran2 = false;
    scheduleDeferred(() => { ran2 = true; });
    assert.equal(ran2, false);
    await new Promise(r => setTimeout(r, 20));
    assert.equal(ran2, true);
  });

  await t('H2: PlayoffRun and PlayoffPath wire scheduleDeferred and cachedPlayoffRace', () => {
    for (const f of ['src/screens/PlayoffRun.tsx', 'src/screens/PlayoffPath.tsx']) {
      const code = src(f);
      assert.match(code, /scheduleDeferred/, `${f} should use scheduleDeferred`);
      assert.match(code, /cachedPlayoffRace/, `${f} should use cachedPlayoffRace`);
    }
  });

  await t('H2: playoff enumeration timing benchmark (Node/tsx, 12 teams)', () => {
    _clearPlayoffRaceCache();
    for (const nG of [6, 12, 14, 16]) {
      const input = make12TeamRace(nG);
      const t0 = performance.now();
      const res = cachedPlayoffRace(input);
      const coldMs = performance.now() - t0;
      const t1 = performance.now();
      const hit = cachedPlayoffRace(input);
      const warmMs = performance.now() - t1;
      assert.equal(res, hit);
      assert.equal(res.usedEnum, true);
      console.log(`     [bench] 12 teams, ${nG} games (2^${nG}=${(1 << nG).toLocaleString()} masks): cold=${coldMs.toFixed(2)}ms, cached=${warmMs.toFixed(4)}ms`);
    }
  });

  // ---------- L1: Single PlayerSheet instance ----------
  await t('L1: App.tsx has one PlayerSheet element, mounted inside the chat Modal while chat is open and at the root otherwise', () => {
    const app = src('App.tsx');
    const elements = app.match(/<PlayerSheet\b/g) || [];
    assert.equal(elements.length, 1, `expected 1 <PlayerSheet> element in App.tsx, found ${elements.length}`);
    assert.match(app, /const playerSheet = <PlayerSheet id=\{videos \? null : player\}/);
    const chatStart = app.indexOf('<Modal visible={chatOpen}');
    const chatEnd = app.indexOf('</Modal>', chatStart);
    assert.ok(chatStart > 0 && chatEnd > chatStart);
    const chatModal = app.slice(chatStart, chatEnd);
    assert.match(chatModal, /\{chatOpen \? playerSheet : null\}/, 'sheet renders inside the chat Modal when chat is open');
    const afterChat = app.slice(chatEnd);
    assert.match(afterChat, /\{chatOpen \? null : playerSheet\}/, 'sheet renders at the root only when chat is closed');
    // the two placements are mutually exclusive, so only one PlayerSheet is ever mounted
  });

  // ---------- H1 review: same-league refresh keeps the loaded bundle ----------
  await t('H1: Stage 1 is applied early only on initial load or a league switch, not on a same-league refresh', () => {
    const app = src('App.tsx');
    assert.match(app, /const showStage1Early = shownLeague\.current !== String\(lid\);/);
    assert.match(app, /shownLeague\.current = b \? String\(b\.league\.league_id\) : null;/);
    assert.match(app, /if \(!showStage1Early \|\| seq !== loadSeq\.current\) return;/);
    // pull-to-refresh reloads the league that is already displayed
    assert.match(app, /await openLeague\(b\.league\.league_id, userId, true\)/);

    // Model the decision the same way App does it.
    const stage1Early = (shown: string | null, lid: string) => shown !== String(lid);
    assert.equal(stage1Early(null, 'L1'), true, 'initial load shows Stage 1 early');
    assert.equal(stage1Early('L1', 'L2'), true, 'league switch shows Stage 1 early');
    assert.equal(stage1Early('L1', 'L1'), false, 'same-league refresh keeps the loaded bundle');
  });

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
