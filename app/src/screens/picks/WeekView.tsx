import React from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { Card, Tap, T } from '../../ui';
import WeekStrip from '../../WeekStrip';
import { C, T as TYPE } from '../../theme';
import { Game, PickMap, weekRecord, pctStr, recStr } from '../../picks/core';
import { REG_WEEKS } from '../../picks/espn';
import { Person } from '../../picks/sync';
import { Big } from './shared';
import { GameCard } from './GameCard';

export const WeekView = React.memo(function WeekView({
  week, curWeek, byWeek, picks, games, groups, mode, setWeek, setMode, enterPast, lastDone, finishedInWeek, err, onPick, people, onOpenPaste,
}: {
  week: number;
  curWeek: number;
  byWeek: Record<number, Game[]>;
  picks: PickMap;
  games: Game[];
  groups: [string, Game[]][];
  mode: 'live' | 'backfill';
  setWeek: (w: number) => void;
  setMode: (m: 'live' | 'backfill') => void;
  enterPast: () => void;
  lastDone: number;
  finishedInWeek: number;
  err: string;
  onPick: (g: Game, abbr: string) => void;
  people: Person[];
  onOpenPaste: () => void;
}) {
  const wr = weekRecord(games, picks);
  return (
    <>
      <WeekStrip
        weeks={Array.from({ length: REG_WEEKS }, (_, i) => i + 1)}
        selected={week}
        current={curWeek}
        onChange={w => { setWeek(w); if (w >= curWeek) setMode('live'); }}
        subtitleFor={w => { const r = weekRecord(byWeek[w] || [], picks); return r.w + r.l ? recStr(r) : w === curWeek ? 'now' : w > curWeek ? '' : '–'; }}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Big v={recStr(wr)} l={`WEEK ${week} W-L`} col={C.mint} />
        <Big v={pctStr(wr)} l="WEEK WIN %" />
        <Big v={`${wr.picked}/${games.length}`} l="PICKED" col={wr.picked === games.length && games.length ? C.green : C.gold} />
      </View>
      {mode === 'backfill' ? (
        <View style={{ borderRadius: 14, borderWidth: 1, borderColor: C.gold, backgroundColor: C.gold + '1A', padding: 11, gap: 8 }} testID="past-picks-banner">
          <Text style={{ color: C.gold, fontWeight: '800' }}>✱ Entering past picks · Week {week}</Text>
          <Text style={T.sub}>{finishedInWeek ? 'Tap who you picked in each finished game. These are marked ✱ and count in your record and on the leaderboard.' : 'No finished games this week. Pick an earlier week above.'}</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Tap onPress={onOpenPaste} label="Paste picks from Notes" hitSlop={6} style={{ borderRadius: 10, borderWidth: 1, borderColor: C.magenta, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Text style={{ color: C.magenta, fontWeight: '800', fontSize: TYPE.sm }}>📋 Paste from Notes</Text>
            </Tap>
            <View style={{ flex: 1 }} />
            <Tap onPress={() => setMode('live')} label="Done entering past picks" hitSlop={6} style={{ borderRadius: 10, backgroundColor: C.gold, paddingHorizontal: 14, paddingVertical: 7 }}>
              <Text style={{ color: C.bg, fontWeight: '900', fontSize: 12.5 }}>Done</Text>
            </Tap>
          </View>
        </View>
      ) : lastDone ? (
        <Tap onPress={enterPast} label="Enter past picks" style={{ alignSelf: 'flex-end', paddingVertical: 2 }}>
          <Text style={{ color: C.gold, fontWeight: '800', fontSize: 13 }}>✱ Enter past picks ›</Text>
        </Tap>
      ) : null}
      {!games.length && !err ? <Card><ActivityIndicator color={C.mint} /><Text style={[T.sub, { textAlign: 'center', marginTop: 6 }]}>Loading week {week}…</Text></Card> : null}
      {groups.map(([day, gs]) => (
        <View key={day} style={{ gap: 8 }}>
          <Text style={{ color: C.sub, fontWeight: '800', fontSize: TYPE.sm, letterSpacing: 0.5, marginTop: 4 }}>{day.toUpperCase()}</Text>
          {gs.map(g => <GameCard key={g.id} g={g} pick={picks[g.id]} mode={mode} onPick={onPick} people={people} />)}
        </View>
      ))}
    </>
  );
});
