import React, { useEffect, useRef, useState } from 'react';
import { View, Text, useWindowDimensions, Platform } from 'react-native';
import { Screen, Card, PlayerRow, useApp, T, Head } from '../ui';
import WeekStrip from '../WeekStrip';
import { VersusBars, TugBar } from '../charts';
import { C } from '../theme';
import { matchupFor, posBreakdown, fmt, projOf, slotLabel, pname, famLabel, byeWeek } from '../model';
import { LiveGame, loadLiveGames, matchupFinal, resultLine, shortResult } from '../live';
import { initialMatchupWeek, shouldPollLiveGames } from '../matchupWeek';
import { useLivePoll } from '../useLivePoll';
import ReportCard from './ReportCard';
import LiveCard from './Live';

export default function Matchup({ requestedWeek, onRequestedWeekApplied }: { requestedWeek?: number | null; onRequestedWeekApplied?: () => void } = {}) {
  const { b } = useApp();
  const { width } = useWindowDimensions();
  const cw = width - 28 - 28;
  const urlWeek = Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('week') : null;
  const [week, setWeek] = useState(() => initialMatchupWeek(requestedWeek, urlWeek, b.week, b.lastScored));
  useEffect(() => { if (requestedWeek != null) onRequestedWeekApplied?.(); }, [requestedWeek, onRequestedWeekApplied]);
  const m = matchupFor(b, week);
  // v0.0.9: a week Sleeper hasn't scored yet is only decided when every starter's game on both sides is final
  const scored = b.isPast || week <= b.lastScored;
  const [games, setGames] = useState<Record<string, LiveGame> | null>(null);
  const hasMatchup = !!m;
  const pollLive = shouldPollLiveGames({ hasMatchup, week, currentWeek: b.week, scored });
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const pollGames = async () => {
    try {
      const g = await loadLiveGames(b.season, week, false);
      if (mountedRef.current) setGames(g);
    } catch {}
  };
  useEffect(() => { if (pollLive) void pollGames(); }, [pollLive, b.season, week, b.loadedAt]);
  useLivePoll(pollGames, 25_000, pollLive);
  const played = !!m && (m.me.points > 0 || (m.opp?.points ?? 0) > 0);
  const weeks = Array.from({ length: b.isPast ? b.lastScored : b.week }, (_, i) => i + 1);
  const strip = (
        <WeekStrip
          weeks={weeks}
          selected={week}
          current={b.week}
          onChange={setWeek}
          subtitleFor={w => (w <= b.lastScored ? '✓' : undefined)}
        />
  );
  if (!m) return <Screen info="matchup" title={`Week ${week}`}>{strip}<Card><Text style={T.body}>No matchup found for week {week}.</Text></Card></Screen>;
  const useProj = !played && !b.isPast;
  const teamOf = (id: string) => b.players[id]?.t;
  const decided = scored || matchupFinal([...m.me.starters, ...(m.opp?.starters || [])].map(id => ({ id, g: games?.[teamOf(id) || ''], team: teamOf(id), bye: !!teamOf(id) && byeWeek(b, id) === week })), games);
  const a = useProj ? m.me.proj : m.me.points, o = useProj ? (m.opp?.proj ?? 0) : (m.opp?.points ?? 0);
  const pa = posBreakdown(b, m.me, useProj), po = posBreakdown(b, m.opp, useProj);
  const rows = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].map(p => ({ label: p, a: pa[p] || 0, b: po[p] || 0 }));
  return (
    <Screen info="matchup" title={`Week ${week}`} subtitle={useProj ? 'Projected' : played ? (decided ? 'Final' : 'Live') : ''}>
      {strip}
      {!b.isPast && (week === b.week || (Platform.OS === 'web' && typeof window !== 'undefined' && Number(new URLSearchParams(window.location.search).get('livewk')) === week)) ? <LiveCard week={week} /> : null}
      <Card accent={a >= o ? C.mint : C.magenta}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ color: C.mint, fontSize: 12, fontWeight: '700' }}>YOU</Text>
            <Text style={{ color: C.text, fontSize: 34, fontWeight: '900' }}>{fmt(a)}</Text>
            <Text style={T.sub} numberOfLines={1}>{m.me.team.name}</Text>
          </View>
          <Text style={{ color: C.dim, fontWeight: '800' }}>VS</Text>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ color: C.magenta, fontSize: 12, fontWeight: '700' }}>{m.opp?.team?.display?.toUpperCase() || 'BYE'}{m.opp?.team ? famLabel(m.opp.team.display).toUpperCase() : ''}</Text>
            <Text style={{ color: C.text, fontSize: 34, fontWeight: '900' }}>{fmt(o)}</Text>
            <Text style={T.sub} numberOfLines={1}>{m.opp?.team?.name || ''}{m.opp?.team ? ` (${m.opp.team.wins}-${m.opp.team.losses})` : ''}</Text>
          </View>
        </View>
        <View style={{ marginTop: 12 }}><TugBar a={a} b={o} width={cw} /></View>
        {/* v0.0.11: one short result pill. Still "Leading by" (never "Won by") until every game for both teams is final */}
        <View style={{ alignSelf: 'center', marginTop: 10, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: (a >= o ? C.mint : C.magenta) + '1F' }}>
          <Text style={{ color: a >= o ? C.mint : C.magenta, fontWeight: '800', fontSize: 13 }}>{shortResult(resultLine(a, o, useProj, decided, fmt))}</Text>
        </View>
      </Card>
      {week <= b.lastScored && !b.isPast ? <ReportCard week={week} /> : null}
      <Card title="Position by position" emoji="⚔️" right={<Text style={T.sub}>{useProj ? 'projected' : 'actual'}</Text>}>
        <VersusBars rows={rows} width={cw} />
        {/* v0.0.11: numbers, not a sentence: +/- per position (green = you're ahead there) */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {rows.filter(r => r.a || r.b).map(r => { const d = r.a - r.b; const col = d > 0 ? C.mint : d < 0 ? C.magenta : C.sub; return (
            <View key={r.label} style={{ borderRadius: 8, borderWidth: 1, borderColor: col + '66', backgroundColor: col + '14', paddingHorizontal: 7, paddingVertical: 3 }}>
              <Text style={{ color: col, fontSize: 11.5, fontWeight: '800' }}>{r.label} {d > 0 ? '+' : ''}{fmt(d)}</Text>
            </View>); })}
        </View>
      </Card>
      <Card title="Head to head" emoji="🧑‍🤝‍🧑">
        {m.me.starters.map((id, i) => {
          const oid = m.opp?.starters[i];
          const av = useProj ? projOf(b, id) : m.me.sp[i] || 0;
          const ov = oid ? (useProj ? projOf(b, oid) : m.opp!.sp[i] || 0) : 0;
          return (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.border }}>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Head id={id} size={26} />
                <View style={{ flex: 1 }}><Text style={{ color: C.text, fontSize: 12 }} numberOfLines={1}>{pname(b, id)}</Text><Text style={{ color: av >= ov ? C.mint : C.sub, fontWeight: '800', fontSize: 13 }}>{fmt(av)}</Text></View>
              </View>
              <Text style={{ width: 40, textAlign: 'center', color: C.dim, fontSize: 10, fontWeight: '700' }}>{slotLabel(b.slots[i] || '')}</Text>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
                <View style={{ flex: 1, alignItems: 'flex-end' }}><Text style={{ color: C.text, fontSize: 12 }} numberOfLines={1}>{oid ? pname(b, oid) : '-'}</Text><Text style={{ color: ov > av ? C.magenta : C.sub, fontWeight: '800', fontSize: 13 }}>{fmt(ov)}</Text></View>
                {oid ? <Head id={oid} size={26} /> : null}
              </View>
            </View>
          );
        })}
      </Card>
    </Screen>
  );
}
