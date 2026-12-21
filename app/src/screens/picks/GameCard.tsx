import React from 'react';
import { View, Text, Image } from 'react-native';
import { Tap } from '../../ui';
import { C, T as TYPE } from '../../theme';
import { avatarUrl } from '../../api';
import { Game, Pick, grade, canPick, started } from '../../picks/core';
import { Person } from '../../picks/sync';
import { logo, timeOf } from './shared';

export const TeamBtn = React.memo(function TeamBtn({
  g, side, pick, mode, onPick, others,
}: {
  g: Game;
  side: 'home' | 'away';
  pick?: Pick;
  mode: 'live' | 'backfill';
  onPick: (abbr: string) => void;
  others: { un: string; av?: string }[];
}) {
  const t = g[side];
  const mine = pick?.team === t.abbr;
  const gr = mine ? grade(g, pick) : 'none';
  const done = g.state === 'post';
  const won = done && g.winner === t.abbr;
  const col = gr === 'W' ? C.green : gr === 'L' ? C.red : gr === 'NR' ? C.sub : mine ? C.banana : C.border; // v0.0.10: banana yellow pick vs green win
  const locked = !canPick(g, mode);
  const statusDesc = mine
    ? (gr === 'W' ? ', your pick won' : gr === 'L' ? ', your pick lost' : gr === 'NR' ? ', no result' : ', your pick')
    : '';
  const scoreDesc = g.state !== 'pre' && t.score != null ? `, score ${t.score}` : '';
  const a11yLabel = `Pick ${t.short} (${side}${t.record ? `, ${t.record}` : ''})${scoreDesc}${statusDesc}${locked && !mine ? ', locked' : ''}`;

  return (
    <Tap
      onPress={() => onPick(t.abbr)}
      label={a11yLabel}
      accessibilityState={{ selected: mine, disabled: locked && !mine }}
      hitSlop={2}
      pressedOpacity={0.7}
      style={{ flex: 1, borderRadius: 14, borderWidth: mine ? 2 : 1, borderColor: col, backgroundColor: mine ? col + '22' : C.card2, padding: 9, alignItems: 'center', gap: 3, opacity: locked && !mine ? 0.75 : 1 }}
    >
      <Image source={{ uri: t.logo || logo(t.abbr) }} style={{ width: 34, height: 34 }} />
      <Text style={{ color: C.text, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{t.short}</Text>
      <Text style={{ color: C.dim, fontSize: TYPE.xs }}>{side === 'home' ? 'home' : 'away'}{t.record ? ` · ${t.record}` : ''}</Text>
      {g.state !== 'pre' && t.score != null ? <Text style={{ color: won ? C.text : C.sub, fontWeight: won ? '900' : '600', fontSize: 18 }}>{t.score}</Text> : null}
      {mine ? <Text style={{ color: col, fontWeight: '900', fontSize: TYPE.xs }}>{gr === 'W' ? '✓ WIN' : gr === 'L' ? '✗ LOSS' : gr === 'NR' ? 'NO RESULT' : 'YOUR PICK'}{pick && pick.src !== 'live' ? ' ✱' : ''}</Text> : null}
      {others.length ? <View style={{ flexDirection: 'row', gap: 2, marginTop: 1 }}>{others.slice(0, 5).map(o => o.av ? <Image key={o.un} source={{ uri: avatarUrl(o.av) }} style={{ width: 15, height: 15, borderRadius: 8 }} /> : <View key={o.un} style={{ width: 15, height: 15, borderRadius: 8, backgroundColor: C.purple, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 8, fontWeight: '800' }}>{o.un[0]?.toUpperCase()}</Text></View>)}</View> : null}
    </Tap>
  );
});

export const GameCard = React.memo(function GameCard({
  g, pick, mode, onPick, people,
}: {
  g: Game;
  pick?: Pick;
  mode: 'live' | 'backfill';
  onPick: (g: Game, abbr: string) => void;
  people: Person[];
}) {
  const open = started(g);
  // other people's picks stay hidden until kickoff (client-side; the store is readable by link)
  const whoPicked = (abbr: string) => (open ? people.filter(p => p.picks[g.id]?.team === abbr).map(p => ({ un: p.un, av: p.av })) : []);
  const hidden = !open ? people.filter(p => p.picks[g.id]).length : 0;
  const status = g.state === 'off' ? 'Postponed · no result' : g.state === 'post' ? (g.tie ? 'Final · tie (no result)' : 'Final') : g.state === 'in' ? '🔴 ' + (g.detail || 'Live') : timeOf(g.kickoff);
  const lock = mode === 'live' && open;
  return (
    <View style={{ backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: mode === 'backfill' && g.state === 'post' ? C.gold + '66' : C.border, padding: 10, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: g.state === 'in' ? C.red : C.sub, fontSize: TYPE.sm, fontWeight: '700' }}>{status}</Text>
        <Text style={{ color: C.dim, fontSize: TYPE.xs }}>{lock ? '🔒 locked' : mode === 'backfill' && g.state === 'post' ? '✱ backfill' : hidden ? `🔒 ${hidden} friend${hidden > 1 ? 's' : ''} picked` : !open ? 'locks at kickoff' : ''}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <TeamBtn g={g} side="away" pick={pick} mode={mode} onPick={a => onPick(g, a)} others={whoPicked(g.away.abbr)} />
        <Text style={{ color: C.dim, fontWeight: '800' }}>{g.neutral ? 'vs' : '@'}</Text>
        <TeamBtn g={g} side="home" pick={pick} mode={mode} onPick={a => onPick(g, a)} others={whoPicked(g.home.abbr)} />
      </View>
    </View>
  );
});
