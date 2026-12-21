import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, FlatList, ScrollView, TextInput, RefreshControl } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Card, Tap, T } from '../../ui';
import { InfoButton } from '../Info';
import { C, T as TYPE } from '../../theme';
import { PctLines } from '../../charts';
import { runningPctPoints } from '../../graphpts';
import { Game, PickMap, seasonRecord, pct, pctStr, recStr } from '../../picks/core';
import { LbMe } from '../../picks/store';
import { Person } from '../../picks/sync';
import { Avatar, Btn, PALETTE, input } from './shared';

export type BoardRow = {
  p: Person;
  s: ReturnType<typeof seasonRecord>;
  bf: number;
  wk?: ReturnType<typeof seasonRecord>['rows'][number]['rec'];
  last?: ReturnType<typeof seasonRecord>['rows'][number];
  me: boolean;
  color: string;
};

export function buildLeaderboardRows(
  me: { user_id: string; username: string; display_name?: string; avatar?: string },
  lbMe: LbMe | null,
  people: Person[],
  byWeek: Record<number, Game[]>,
  weeks: number[],
  myPicks: PickMap,
  curWeek: number,
  inclBf: boolean,
): { rows: BoardRow[]; ranked: BoardRow[] } {
  const mine: Person = { uid: lbMe?.uid || me.user_id, un: lbMe?.un || me.display_name || me.username, av: lbMe?.av || me.avatar, picks: myPicks, late: 0 };
  const filt = (p: PickMap) => (inclBf ? p : Object.fromEntries(Object.entries(p).filter(([, x]) => x.src === 'live')));
  const rows: BoardRow[] = [mine, ...people].map((p, i) => {
    const s = seasonRecord(byWeek, filt(p.picks), weeks);
    const bf = inclBf ? seasonRecord(byWeek, p.picks, weeks).total.backfilled : 0;
    return {
      p,
      s,
      bf,
      wk: s.rows.find(r => r.week === curWeek)?.rec,
      last: s.rows.filter(r => r.rec.w + r.rec.l).slice(-1)[0],
      me: i === 0,
      color: PALETTE[i % PALETTE.length],
    };
  });
  const ranked = [...rows].sort((a, b) => pct(b.s.total) - pct(a.s.total) || b.s.total.w - a.s.total.w);
  return { rows, ranked };
}

export const LeaderboardRow = React.memo(function LeaderboardRow({
  row: r, index: i, total, curWeek,
}: {
  row: BoardRow;
  index: number;
  total: number;
  curWeek: number;
}) {
  return (
    <View style={{ backgroundColor: C.card, borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.gold + '66', paddingHorizontal: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: i < total - 1 ? 1 : 0, borderBottomColor: C.border }}>
        <Text style={{ color: i === 0 ? C.gold : C.sub, fontWeight: '900', width: 18, fontSize: 15 }}>{i + 1}</Text>
        <Avatar av={r.p.av} un={r.p.un} col={r.color} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: r.me ? C.mint : C.text, fontWeight: '800' }} numberOfLines={1}>{r.p.un}{r.me ? ' (you)' : ''}</Text>
          <Text style={{ color: C.dim, fontSize: TYPE.xs }}>Wk {curWeek}: {r.wk && r.wk.w + r.wk.l ? recStr(r.wk) : r.wk?.picked ? `${r.wk.picked} picked` : 'no picks yet'}{r.bf ? ` · ✱${r.bf}` : ''}{r.p.late ? ` · ${r.p.late} late` : ''}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ color: C.text, fontWeight: '900', fontSize: TYPE.lg }}>{recStr(r.s.total)}</Text>
          <Text style={{ color: pct(r.s.total) >= 0.5 ? C.green : C.red, fontWeight: '800', fontSize: TYPE.sm }}>{pctStr(r.s.total)}</Text>
        </View>
      </View>
    </View>
  );
});

export type BoardProps = {
  me: { user_id: string; username: string; display_name?: string; avatar?: string };
  lbMe: LbMe | null;
  locked: boolean;
  onUnlock: (pw: string) => Promise<'ok' | 'wrong' | 'offline'>;
  onLock: () => void;
  people: Person[];
  byWeek: Record<number, Game[]>;
  weeks: number[];
  myPicks: PickMap;
  curWeek: number;
  width: number;
  inclBf: boolean;
  setInclBf: (v: boolean) => void;
  state: { loading?: boolean; err?: string; stale?: boolean; pending?: number; at?: number };
  onJoin: () => void;
  onReload: () => void;
  onLeave: () => void;
  pendingLabel: (n: number) => string;
  topHeader: React.ReactNode;
  refreshing: boolean;
  onRefresh: () => void;
};

/** Full-screen FlatList for the Leaderboard tab so rows are virtualized with no nested ScrollView. */
export const LeaderboardScreen = React.memo(function LeaderboardScreen(props: BoardProps) {
  const {
    me, lbMe, locked, onUnlock, onLock, people, byWeek, weeks, myPicks, curWeek, width,
    inclBf, setInclBf, state, onJoin, onReload, onLeave, pendingLabel, topHeader, refreshing, onRefresh,
  } = props;
  const sample = people.some(p => p.sample);
  const needsGate = (locked && !sample) || (!lbMe && !sample);

  const { rows, ranked } = useMemo(
    () => (needsGate ? { rows: [], ranked: [] } : buildLeaderboardRows(me, lbMe, people, byWeek, weeks, myPicks, curWeek, inclBf)),
    [needsGate, me, lbMe, people, byWeek, weeks, myPicks, curWeek, inclBf]
  );
  const played = useMemo(() => weeks.filter(w => (byWeek[w] || []).some(g => g.state === 'post')), [weeks, byWeek]);

  const renderRow = useCallback(
    ({ item, index }: { item: BoardRow; index: number }) => (
      <View style={{ paddingHorizontal: 14 }}>
        <LeaderboardRow row={item} index={index} total={ranked.length} curWeek={curWeek} />
      </View>
    ),
    [ranked.length, curWeek]
  );

  if (needsGate) {
    return (
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.mint} colors={[C.mint]} progressBackgroundColor={C.card} />}
      >
        {topHeader}
        <View style={{ paddingHorizontal: 14, gap: 12 }}>
          {locked && !sample ? <UnlockCard onUnlock={onUnlock} /> : (
            <Card title="Shared leaderboard" emoji="🏆" accent={C.gold}>
              <Text style={T.body}>See how your picks stack up against friends and anyone else in your leagues who uses Galaxy Gridiron.</Text>
              <Text style={[T.sub, { marginTop: 6 }]}>You choose your Sleeper username once and your picks are shared under it with everyone who has the leaderboard password. Other people's picks for a game stay hidden in the app until it kicks off.</Text>
              <Tap onPress={onJoin} label="Join the leaderboard" style={{ borderRadius: 14, overflow: 'hidden', marginTop: 12 }}>
                <LinearGradient colors={[C.gold, C.magenta]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ padding: 13, alignItems: 'center' }}>
                  <Text style={{ color: '#fff', fontWeight: '900' }}>Join the leaderboard</Text>
                </LinearGradient>
              </Tap>
            </Card>
          )}
        </View>
      </ScrollView>
    );
  }

  return (
    <FlatList
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: 96 }}
      data={ranked}
      renderItem={renderRow}
      keyExtractor={r => r.p.uid}
      initialNumToRender={15}
      windowSize={7}
      removeClippedSubviews={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.mint} colors={[C.mint]} progressBackgroundColor={C.card} />}
      ListHeaderComponent={
        <View>
          {topHeader}
          <View style={{ paddingHorizontal: 14, gap: 12 }}>
            {sample ? <View style={{ borderRadius: 12, borderWidth: 1, borderColor: C.gold, backgroundColor: C.gold + '1A', padding: 10 }}><Text style={{ color: C.gold, fontWeight: '800', fontSize: 12.5 }}>SAMPLE DATA: the two sample rows are made up for this preview. Real rows appear once they join.</Text></View> : null}
            <View style={{ backgroundColor: C.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 6, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.gold + '66', overflow: 'hidden' }}>
              <LinearGradient colors={[C.gold + '30', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: C.text, fontSize: 15, fontWeight: '700', flexShrink: 1, paddingRight: 8 }}>🏆  Leaderboard</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Tap onPress={onReload} label="Sync leaderboard" hitSlop={8}>
                    <Text style={{ color: C.mint, fontSize: TYPE.sm, fontWeight: '700' }}>{state.loading ? 'Syncing…' : '↻ Sync'}</Text>
                  </Tap>
                  <InfoButton k="picksboard" size={20} />
                </View>
              </View>
            </View>
          </View>
        </View>
      }
      ListFooterComponent={
        <View style={{ paddingHorizontal: 14, gap: 12 }}>
          <View style={{ backgroundColor: C.card, borderBottomLeftRadius: 16, borderBottomRightRadius: 16, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.gold + '66' }}>
            <Tap onPress={() => setInclBf(!inclBf)} label="Include backfilled picks entered after the game" accessibilityRole="checkbox" accessibilityState={{ checked: inclBf }} hitSlop={4} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: inclBf ? C.gold : C.border, backgroundColor: inclBf ? C.gold : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{inclBf ? <Text style={{ color: C.bg, fontWeight: '900', fontSize: TYPE.sm }}>✓</Text> : null}</View>
              <Text style={{ color: C.sub, fontSize: 12.5 }}>Include backfilled picks ✱ (entered after the game)</Text>
            </Tap>
            {lbMe ? <Text style={[T.sub, { marginTop: 8 }]}>Sharing as {lbMe.un}{state.pending ? ` · ${pendingLabel(state.pending)}` : ' · synced'}{state.stale ? ' · offline copy' : ''}. Tap (i) for how it works.</Text> : null}
            {state.err ? <Text style={{ color: C.gold, fontSize: TYPE.sm, marginTop: 4 }}>{state.err}</Text> : null}
            {lbMe ? <Tap onPress={onLeave} label="Stop sharing picks on this phone" style={{ marginTop: 8, alignSelf: 'flex-start' }}><Text style={{ color: C.dim, fontSize: TYPE.sm }}>Stop sharing on this phone</Text></Tap> : null}
            {!sample ? <Tap onPress={onLock} label="Forget leaderboard password on this phone" style={{ marginTop: 6, alignSelf: 'flex-start' }}><Text style={{ color: C.dim, fontSize: TYPE.sm }}>Forget the leaderboard password on this phone</Text></Tap> : null}
          </View>

          <Card title="Running win % by week" emoji="🌌" right={<Text style={T.sub}>dashes = weeks skipped</Text>}>
            <PctLines width={width} labels={played.map(w => 'W' + w)} series={rows.map(r => ({ name: r.p.un + (r.me ? ' (you)' : ''), color: r.color, values: runningPctPoints(r.s.rows, played) }))} />
          </Card>

          <Card title="Picks by week" emoji="🗓️">
            <WeekGrid rows={rows.map(r => ({ uid: r.p.uid, name: r.p.un.replace(' (sample)', '*'), color: r.color, recs: Object.fromEntries(r.s.rows.map(y => [y.week, y.rec])) }))} weeks={[...played].reverse()} width={width} />
            <Text style={[T.sub, { marginTop: 6 }]}>Newest week first. Gold = best that week.</Text>
          </Card>
        </View>
      }
    />
  );
});

/** v0.0.10: newest week first, frozen name column, fade + arrow when there are more weeks to the right. */
const NAME_W = 92, CELL_W = 46, ROW_H = 28;
export const WeekGrid = React.memo(function WeekGrid({ rows, weeks, width }: { rows: { uid: string; name: string; color: string; recs: Record<number, { w: number; l: number }> }[]; weeks: number[]; width: number }) {
  const [x, setX] = useState(0);
  const [viewW, setViewW] = useState(Math.max(CELL_W, width - NAME_W));
  const fullW = weeks.length * CELL_W;
  const more = fullW - viewW - x > 4;
  const best = (w: number) => Math.max(0, ...rows.map(o => o.recs[w]?.w || 0));
  return (
    <View>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: NAME_W }}>
          <View style={{ height: ROW_H - 8 }} />
          {rows.map(r => <View key={r.uid} style={{ height: ROW_H, justifyContent: 'center' }}><Text style={{ color: r.color, fontSize: TYPE.sm, fontWeight: '800' }} numberOfLines={1}>{r.name}</Text></View>)}
        </View>
        <View style={{ flex: 1 }} onLayout={e => setViewW(e.nativeEvent.layout.width)}>
          <ScrollView horizontal showsHorizontalScrollIndicator onScroll={e => setX(e.nativeEvent.contentOffset.x)} scrollEventThrottle={32}>
            <View>
              <View style={{ flexDirection: 'row', height: ROW_H - 8 }}>{weeks.map(w => <Text key={w} style={{ width: CELL_W, color: C.dim, fontSize: TYPE.xs, textAlign: 'center', fontWeight: '700' }}>W{w}</Text>)}</View>
              {rows.map(r => (
                <View key={r.uid} style={{ flexDirection: 'row', height: ROW_H, alignItems: 'center' }}>
                  {weeks.map(w => { const rec = r.recs[w] || { w: 0, l: 0 }; const top = rec.w + rec.l > 0 && rec.w === best(w); return <Text key={w} style={{ width: CELL_W, textAlign: 'center', color: rec.w + rec.l ? (top ? C.gold : C.text) : C.dim, fontSize: TYPE.sm, fontWeight: top && rec.w ? '900' : '600' }}>{rec.w + rec.l ? recStr(rec as any) : '–'}</Text>; })}
                </View>
              ))}
            </View>
          </ScrollView>
          {more ? (
            <View pointerEvents="none" style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 44, justifyContent: 'center', alignItems: 'flex-end' }}>
              <LinearGradient colors={['rgba(22,28,51,0)', C.card]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
              <Text style={{ color: C.mint, fontSize: 18, fontWeight: '900', paddingRight: 2 }}>›</Text>
            </View>
          ) : null}
        </View>
      </View>
      {more ? <Text style={{ color: C.mint, fontSize: TYPE.xs, marginTop: 4, textAlign: 'right' }}>Swipe for older weeks ›</Text> : null}
    </View>
  );
});

/** v0.0.12: the shared leaderboard is for friends and family. The password is turned into the leaderboard's address on
 * this phone with a one-way hash; the password itself is never saved or sent anywhere. */
function UnlockCard({ onUnlock }: { onUnlock: (pw: string) => Promise<'ok' | 'wrong' | 'offline'> }) {
  const [pw, setPw] = useState('');
  const [st, setSt] = useState<{ busy?: boolean; err?: string }>({});
  const go = async () => {
    setSt({ busy: true });
    const r = await onUnlock(pw);
    if (r === 'ok') { setPw(''); setSt({}); return; }
    setSt({ err: r === 'wrong' ? "That password didn't work. Check with the app owner." : "Couldn't check right now. Try again when you have signal." });
  };
  return (
    <Card title="Shared leaderboard" emoji="🔒" accent={C.gold}>
      <Text style={T.body}>The shared leaderboard is for friends and family. Ask the app owner for the leaderboard password, then enter it once here.</Text>
      <Text style={[T.sub, { marginTop: 6 }]}>Your own picks and records work without it. They just stay on this phone.</Text>
      <TextInput value={pw} onChangeText={t => { setPw(t); if (st.err) setSt({}); }} placeholder="Leaderboard password" placeholderTextColor={C.dim} secureTextEntry autoCapitalize="none" autoCorrect={false} style={[input, { marginTop: 10 }]} onSubmitEditing={go} />
      <View style={{ flexDirection: 'row', marginTop: 10 }}><Btn label={st.busy ? 'Checking…' : 'Unlock leaderboard'} onPress={go} disabled={!pw.trim() || !!st.busy} /></View>
      {st.err ? <Text style={{ color: C.red, marginTop: 8, fontSize: 12.5 }}>{st.err}</Text> : null}
    </Card>
  );
}
