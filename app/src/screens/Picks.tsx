// NFL game Picks: weekly pick'em tracker outside the fantasy leagues. Schedule + scores from ESPN's public
// scoreboard, picks stored on the phone per Sleeper user, optional shared leaderboard (friends & family, unlocked with a shared password; v0.0.12).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, useWindowDimensions, Platform } from 'react-native';
import { Header, Card, useApp } from '../ui';
import { C, T as TYPE } from '../theme';
import { useLivePoll } from '../useLivePoll';
import { Game, PickMap, seasonRecord, canPick, started, pctStr, recStr, exportFile, mergePicks } from '../picks/core';
import { loadWeek, nflNow, REG_WEEKS } from '../picks/espn';
import { loadPicks, savePicks, loadLbMe, saveLbMe, LbMe, loadPref, savePref } from '../picks/store';
import { fetchSnaps, resolve, snapshotFor, enqueue, flush, pendingCount, Person, setFamilyKey, probeFamilyKey } from '../picks/sync';
import WaitingToShare from './WaitingToShare';
import { deriveFamilyKey, validKey, FamilyKey } from '../picks/family';
import { getSecret, setSecret, delSecret } from '../ai/secure';
import { restoreFromServer, onRestored, mergeRestored, weeksToShare, restoreMessage } from '../picks/restore';
import { restoreTagsOnStart, restoreTagsMessage } from '../tags/restore';
import { flushTags } from '../tags/sync';
import { Avatar, Seg, View_, dayKey } from './picks/shared';
import { WeekView } from './picks/WeekView';
import { RecordView } from './picks/RecordView';
import { LeaderboardScreen } from './picks/Leaderboard';
import { PasteSheet, ExportSheet, ImportSheet, JoinSheet } from './picks/Sheets';

export { Sheet } from './picks/shared';
export { PASTE_DEMO, ExportSheet, ImportSheet } from './picks/Sheets';

const qp = (k: string) => (Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get(k) : null);
const pendingLabel = (n: number) => `${n} update${n > 1 ? 's' : ''} waiting to share`;

// Clearly-labelled made-up rows, only for the web screenshot (?lbsample=1)
function samplePeople(byWeek: Record<number, Game[]>, upto: number): Person[] {
  const mk = (uid: string, un: string, hit: number, seed: number): Person => {
    const picks: PickMap = {};
    let s = seed;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let w = 1; w <= upto; w++) for (const g of byWeek[w] || []) {
      const fav = g.winner || g.home.abbr;
      const other = fav === g.home.abbr ? g.away.abbr : g.home.abbr;
      picks[g.id] = { team: rnd() < hit ? fav : other, week: w, at: 0, src: 'live' };
    }
    return { uid, un, picks, late: 0, sample: true };
  };
  return [mk('s1', 'Sample player A', 0.64, 7), mk('s2', 'Sample player B', 0.57, 21)];
}

export default function Picks() {
  const { me } = useApp();
  const { width } = useWindowDimensions();
  const [season, setSeason] = useState(0);
  const [curWeek, setCurWeek] = useState(0);
  const [week, setWeek] = useState(0);
  const [byWeek, setByWeek] = useState<Record<number, Game[]>>({});
  const [picks, setPicks] = useState<PickMap>({});
  const [view, setView] = useState<View_>((qp('pview') as View_) || 'week');
  const [mode, setMode] = useState<'live' | 'backfill'>(qp('backfill') ? 'backfill' : 'live');
  const [toast, setToast] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState('');
  const [lbMe, setLbMe] = useState<LbMe | null>(null);
  // v0.0.12: derived family-leaderboard collections (never the password). null = no shared leaderboard on this device.
  const [fk, setFk] = useState<FamilyKey | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [lbState, setLbState] = useState<{ loading?: boolean; err?: string; stale?: boolean; pending?: number; at?: number }>({});
  const [inclBf, setInclBf] = useState(true);
  const [sheet, setSheet] = useState<null | 'paste' | 'export' | 'import' | 'join'>((qp('psheet') as any) || null);
  const picksRef = useRef<PickMap>({});
  const flushT = useRef<any>(null);
  const uid = me.user_id;

  const loadAll = useCallback(async (force = false) => {
    try {
      const n = await nflNow();
      setSeason(n.season); setCurWeek(n.week); setWeek(w => w || Number(qp('pweek')) || n.week);
      const p = await loadPicks(uid, n.season);
      if (qp('seedpicks') && !Object.keys(p).length) (globalThis as any).__seed = true;
      picksRef.current = p; setPicks(p);
      const cur = await loadWeek(n.season, n.week, force);
      setByWeek(b => ({ ...b, [n.week]: cur }));
      const rest = Array.from({ length: REG_WEEKS }, (_, i) => i + 1).filter(w => w !== n.week);
      for (let i = 0; i < rest.length; i += 4) {
        const chunk = await Promise.all(rest.slice(i, i + 4).map(w => loadWeek(n.season, w, force && w <= n.week).then(g => [w, g] as const).catch(() => [w, null] as const)));
        setByWeek(b => { const o = { ...b }; chunk.forEach(([w, g]) => { if (g) o[w] = g; }); return o; });
      }
      setErr('');
    } catch (e: any) { setErr(e?.message || String(e)); }
  }, [uid]);

  useEffect(() => { getSecret('lb_family').then(v => { let k: any = null; try { k = JSON.parse(v || 'null'); } catch {} if (validKey(k)) { setFamilyKey(k); setFk(k); } }); }, []);
  useEffect(() => onRestored(async () => { if (!season) return; const r = mergeRestored(picksRef.current, await loadPicks(uid, season)); picksRef.current = r.picks; setPicks(r.picks); }), [uid, season]);
  useEffect(() => { loadAll(); loadLbMe(uid).then(setLbMe); loadPref('inclBf', '1').then(v => setInclBf(v === '1')); }, [uid]);

  // demo seeding for screenshots (?seedpicks=1)
  useEffect(() => {
    if (!(globalThis as any).__seed || !season) return;
    const ws = Object.keys(byWeek).map(Number).filter(w => w < curWeek);
    if (ws.length < curWeek - 1) return;
    (globalThis as any).__seed = false;
    const p: PickMap = {}; let s = 5;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (const w of ws) for (const g of byWeek[w]) { const fav = g.winner || g.home.abbr; p[g.id] = { team: rnd() < 0.66 ? fav : (fav === g.home.abbr ? g.away.abbr : g.home.abbr), week: w, at: 0, src: w <= 3 ? 'paste' : 'backfill' }; }
    const cur = byWeek[curWeek] || []; cur.slice(0, 6).forEach((g, i) => { p[g.id] = { team: i % 3 ? g.home.abbr : g.away.abbr, week: curWeek, at: 0, src: 'live' }; });
    picksRef.current = p; setPicks(p);
  }, [byWeek, season, curWeek]);

  // refresh scores every minute while games are on (paused when app is backgrounded)
  const live = (byWeek[curWeek] || []).some(g => g.state === 'in' || (started(g) && g.state === 'pre'));
  useLivePoll(
    () => loadWeek(season, curWeek, true).then(g => setByWeek(b => ({ ...b, [curWeek]: g }))).catch(() => {}),
    60_000,
    live && !!season,
  );

  const allGames = useMemo(() => { const m: Record<string, Game> = {}; Object.values(byWeek).flat().forEach(g => (m[g.id] = g)); return m; }, [byWeek]);

  const loadBoard = useCallback(async (force = false) => {
    if (!season) return;
    if (qp('lbsample')) { setPeople(samplePeople(byWeek, curWeek - 1)); setLbState({ at: Date.now() }); return; }
    setLbState(s => ({ ...s, loading: true }));
    try {
      const f = await flush();
      const r = await fetchSnaps(season, force);
      setPeople(resolve(r.snaps, allGames).filter(p => p.uid !== (lbMe?.uid || uid)));
      setLbState({ stale: r.stale, pending: f.left, at: Date.now(), err: f.error && f.left ? `Couldn't sync yet (${f.error}); ${f.left} update${f.left > 1 ? 's' : ''} queued` : undefined });
    } catch (e: any) { setLbState({ err: 'Leaderboard offline: ' + (e?.message || e), pending: await pendingCount() }); }
  }, [season, allGames, lbMe, uid, curWeek, byWeek]);
  useEffect(() => { if ((lbMe && fk) || qp('lbsample')) loadBoard(); }, [lbMe, fk, season, Object.keys(byWeek).length]);

  const flash = useCallback((t: string) => { setToast(t); setTimeout(() => setToast(x => (x === t ? '' : x)), 2600); }, []);
  const commit = useCallback(async (next: PickMap, weeks: number[]) => {
    picksRef.current = next; setPicks(next);
    await savePicks(uid, season, next);
    if (lbMe && fk) {
      for (const w of new Set(weeks)) await enqueue(snapshotFor(lbMe, season, w, next));
      clearTimeout(flushT.current);
      flushT.current = setTimeout(() => flush().then(r => setLbState(s => ({ ...s, pending: r.left, err: r.error && r.left ? `Saved on your phone; sharing when back online (${r.left} queued)` : undefined }))), 2500);
    }
  }, [uid, season, lbMe, fk]);

  useEffect(() => { (async () => {
    if (!lbMe || !fk || !season) return;
    const raw = await loadPref('resync:' + uid, '');
    if (!raw) return;
    await savePref('resync:' + uid, '');
    const p = await loadPicks(uid, season); picksRef.current = p; setPicks(p);
    try { commit(p, JSON.parse(raw)); } catch {}
  })(); }, [lbMe, fk, season, uid]);

  const onPick = useCallback((g: Game, abbr: string) => {
    const cur = picksRef.current[g.id];
    if (!canPick(g, mode)) {
      if (cur?.team === abbr) return;
      flash(mode === 'live' ? (g.state === 'post' ? 'Locked at kickoff. Use "Pick past winners" to fill in finished games.' : 'Locked: this game has kicked off.') : g.state === 'in' ? 'This game is still on. Backfill works once it is final.' : "This game hasn't been played yet. Switch back to live picks.");
      return;
    }
    const next = { ...picksRef.current };
    if (cur?.team === abbr) delete next[g.id];
    else next[g.id] = { team: abbr, week: g.week, at: Date.now(), src: mode === 'live' ? 'live' : 'backfill' };
    commit(next, [g.week]);
  }, [mode, commit, flash]);

  const weeks = useMemo(() => Array.from({ length: Math.max(1, curWeek) }, (_, i) => i + 1), [curWeek]);
  const season_ = useMemo(() => seasonRecord(byWeek, picks, weeks), [byWeek, picks, weeks]);
  const games = byWeek[week] || [];
  const finishedInWeek = games.filter(g => g.state === 'post').length;
  const lastDone = useMemo(() => { for (let w = Math.max(curWeek, 1); w >= 1; w--) if ((byWeek[w] || []).some(g => g.state === 'post')) return w; return 0; }, [curWeek, byWeek]);
  const enterPast = useCallback(() => { if (!finishedInWeek && lastDone) setWeek(lastDone); setView('week'); setMode('backfill'); }, [finishedInWeek, lastDone]);
  const groups = useMemo(() => { const m: [string, Game[]][] = []; for (const g of games) { const k = dayKey(g.kickoff); const last = m[m.length - 1]; if (last && last[0] === k) last[1].push(g); else m.push([k, [g]]); } return m; }, [games]);
  const cw = width - 28 - 24;

  const refresh = useCallback(async () => { setRefreshing(true); await loadAll(true); if (lbMe && fk) await loadBoard(true); setRefreshing(false); }, [loadAll, lbMe, fk, loadBoard]);
  const onSelectRecordWeek = useCallback((w: number) => { setWeek(w); setView('week'); }, []);
  const onOpenPaste = useCallback(() => setSheet('paste'), []);
  const onSetInclBf = useCallback((v: boolean) => { setInclBf(v); savePref('inclBf', v ? '1' : '0'); }, []);
  const onJoinOpen = useCallback(() => setSheet('join'), []);
  const onReloadBoard = useCallback(() => loadBoard(true), [loadBoard]);
  const onLeaveBoard = useCallback(async () => { await saveLbMe(uid, null); setLbMe(null); flash('Stopped sharing picks on this phone.'); }, [uid, flash]);
  const onLockBoard = useCallback(async () => { await delSecret('lb_family'); setFamilyKey(null); setFk(null); setPeople([]); flash('Forgot the leaderboard password on this phone.'); }, [flash]);
  const onUnlockBoard = useCallback(async (pw: string) => {
    const k = deriveFamilyKey(pw);
    const r = await probeFamilyKey(k);
    if (r !== 'ok') return r;
    await setSecret('lb_family', JSON.stringify(k)); setFamilyKey(k); setFk(k);
    restoreFromServer({ season, curWeek, who: { uid, username: me.username, display: me.display_name }, load: () => loadPicks(uid, season), save: p => savePicks(uid, season, p), loadWeek: (s, w) => loadWeek(s, w) })
      .then(rr => { const m = restoreMessage(rr, true); if (m) flash(m); }).catch(() => {});
    restoreTagsOnStart({ uid, username: me.username, display: me.display_name, av: me.avatar }, () => getSecret('lb_family')).then(rr => { const m = restoreTagsMessage(rr); if (m) flash(m); }).catch(() => {});
    flushTags().catch(() => {});
    return 'ok' as const;
  }, [season, curWeek, uid, me.username, me.display_name, flash]);

  const topChrome = (
    <>
      <Header info="picks" title="Picks" pill={`NFL ${season || ''} · all leagues`} subtitle={`Week ${curWeek || '…'} · season ${recStr(season_.total)} (${pctStr(season_.total)})`}
        right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Avatar av={me.avatar} un={me.username} size={34} col={C.mint} /></View>} />
      <View style={{ paddingHorizontal: 14, paddingVertical: 8, backgroundColor: C.bg }}><Seg v={view} set={setView} /></View>
      <View style={{ paddingHorizontal: 14, gap: 12, marginBottom: 12 }}>
        <WaitingToShare />
        {err ? <Card><Text style={{ color: C.red }}>Couldn't load the NFL schedule: {err}. Pull down to retry.</Text></Card> : null}
      </View>
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {view === 'board' ? (
        <LeaderboardScreen
          me={me}
          lbMe={lbMe}
          locked={!fk}
          onUnlock={onUnlockBoard}
          onLock={onLockBoard}
          people={people}
          byWeek={byWeek}
          weeks={weeks}
          myPicks={picks}
          curWeek={curWeek}
          width={cw}
          inclBf={inclBf}
          setInclBf={onSetInclBf}
          state={lbState}
          onJoin={onJoinOpen}
          onReload={onReloadBoard}
          onLeave={onLeaveBoard}
          pendingLabel={pendingLabel}
          topHeader={topChrome}
          refreshing={refreshing}
          onRefresh={refresh}
        />
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 96 }} stickyHeaderIndices={[1]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.mint} colors={[C.mint]} progressBackgroundColor={C.card} />}>
          <Header info="picks" title="Picks" pill={`NFL ${season || ''} · all leagues`} subtitle={`Week ${curWeek || '…'} · season ${recStr(season_.total)} (${pctStr(season_.total)})`}
            right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Avatar av={me.avatar} un={me.username} size={34} col={C.mint} /></View>} />
          <View style={{ paddingHorizontal: 14, paddingVertical: 8, backgroundColor: C.bg }}><Seg v={view} set={setView} /></View>
          <View style={{ paddingHorizontal: 14, gap: 12 }}>
            <WaitingToShare />
            {err ? <Card><Text style={{ color: C.red }}>Couldn't load the NFL schedule: {err}. Pull down to retry.</Text></Card> : null}

            {view === 'week' && (
              <WeekView
                week={week}
                curWeek={curWeek}
                byWeek={byWeek}
                picks={picks}
                games={games}
                groups={groups}
                mode={mode}
                setWeek={setWeek}
                setMode={setMode}
                enterPast={enterPast}
                lastDone={lastDone}
                finishedInWeek={finishedInWeek}
                err={err}
                onPick={onPick}
                people={people}
                onOpenPaste={onOpenPaste}
              />
            )}

            {view === 'record' && (
              <RecordView
                season={season}
                curWeek={curWeek}
                byWeek={byWeek}
                picks={picks}
                season_={season_}
                cw={cw}
                lastDone={lastDone}
                enterPast={enterPast}
                onSelectWeek={onSelectRecordWeek}
              />
            )}
          </View>
        </ScrollView>
      )}

      {toast ? <View style={{ position: 'absolute', left: 16, right: 16, bottom: 16, backgroundColor: C.card2, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.mint }}><Text style={{ color: C.text, textAlign: 'center', fontWeight: '700', fontSize: TYPE.sm }}>{toast}</Text></View> : null}

      <PasteSheet open={sheet === 'paste'} onClose={() => setSheet(null)} byWeek={byWeek} curWeek={curWeek} picks={picks}
        onSave={(res) => {
          const next = { ...picksRef.current }; let kept = 0;
          for (const m of res.matched) { if (next[m.gameId]?.src === 'live') { kept++; continue; } next[m.gameId] = { team: m.team, week: m.week, at: Date.now(), src: 'paste' }; }
          commit(next, res.matched.map(m => m.week)); setSheet(null);
          flash(`Saved ${res.matched.length - kept} picks${kept ? ` (kept ${kept} you made in the app)` : ''}`);
        }} />
      <ExportSheet open={sheet === 'export'} onClose={() => setSheet(null)} text={JSON.stringify(exportFile(uid, me.username, season, picks), null, 1)} n={Object.keys(picks).length} />
      <ImportSheet open={sheet === 'import'} onClose={() => setSheet(null)} onImport={(inc, modeI) => { const r = mergePicks(picksRef.current, inc, modeI); commit(r.picks, Object.values(inc).map(p => p.week)); setSheet(null); flash(`Imported: ${r.added} added, ${r.replaced} replaced${r.kept ? `, ${r.kept} kept yours` : ''}`); }} />
      <JoinSheet open={sheet === 'join'} onClose={() => setSheet(null)} defaultName={me.display_name || me.username}
        onJoin={async (u) => {
          const m: LbMe = { uid: u.user_id, un: u.display_name || u.username, av: u.avatar || undefined, display: u.display_name, joinedAt: Date.now() };
          await saveLbMe(uid, m); setLbMe(m); setSheet(null);
          const ws = weeksToShare(picksRef.current);
          for (const w of ws) await enqueue(snapshotFor(m, season, w, picksRef.current));
          flash(`Joined as ${m.un}. Sharing your picks…`);
        }} />
    </View>
  );
}
