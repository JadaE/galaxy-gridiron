import React from 'react';
import { View, Text } from 'react-native';
import { Card, Tap, T } from '../../ui';
import { C, T as TYPE } from '../../theme';
import { PickChart } from '../../charts';
import { Game, PickMap, weekRecord, seasonRecord, pct, pctStr, recStr } from '../../picks/core';
import { Big } from './shared';

export const RecordView = React.memo(function RecordView({
  season, curWeek, byWeek, picks, season_, cw, lastDone, enterPast, onSelectWeek,
}: {
  season: number;
  curWeek: number;
  byWeek: Record<number, Game[]>;
  picks: PickMap;
  season_: ReturnType<typeof seasonRecord>;
  cw: number;
  lastDone: number;
  enterPast: () => void;
  onSelectWeek: (w: number) => void;
}) {
  return (
    <>
      {lastDone ? (
        <Tap onPress={enterPast} label="Enter past picks" style={{ alignSelf: 'flex-end' }}>
          <Text style={{ color: C.gold, fontWeight: '800', fontSize: 13 }}>✱ Enter past picks ›</Text>
        </Tap>
      ) : null}
      <Card title="Season record" emoji="📈" accent={C.mint} right={<Text style={{ color: C.dim, fontSize: TYPE.xs }}>{season}</Text>}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Big v={recStr(season_.total)} l="SEASON W-L" col={C.mint} />
          <Big v={pctStr(season_.total)} l="SEASON WIN %" col={pct(season_.total) >= 0.5 ? C.green : C.red} />
          <Big v={recStr(weekRecord(byWeek[curWeek] || [], picks))} l={`WEEK ${curWeek} W-L`} />
        </View>
        <View style={{ marginTop: 10 }}>
          <PickChart width={cw} current={curWeek} weeks={season_.rows.map(r => ({ w: r.week, pct: r.rec.w + r.rec.l ? pct(r.rec) : null, cum: r.rec.w + r.rec.l ? r.cumPct : null, n: r.rec.w + r.rec.l }))} />
        </View>
        {season_.total.backfilled ? <Text style={[T.sub, { marginTop: 6 }]}>✱ {season_.total.backfilled} backfilled pick{season_.total.backfilled > 1 ? 's' : ''} included. {season_.total.nr ? `${season_.total.nr} tie/postponed = no result.` : ''}</Text> : season_.total.nr ? <Text style={[T.sub, { marginTop: 6 }]}>{season_.total.nr} tie/postponed = no result.</Text> : null}
      </Card>
      <Card title="Week by week" emoji="🗓️">
        {season_.rows.slice().reverse().map(r => {
          const p = r.rec.w + r.rec.l ? pct(r.rec) : null;
          return (
            <Tap key={r.week} onPress={() => onSelectWeek(r.week)} label={`Open Week ${r.week} picks`} hitSlop={2} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: C.border, gap: 10 }}>
              <Text style={{ color: r.week === curWeek ? C.mint : C.text, fontWeight: '800', width: 52 }}>Wk {r.week}</Text>
              <Text style={{ color: C.text, fontWeight: '800', width: 44 }}>{r.rec.w + r.rec.l ? recStr(r.rec) : '–'}</Text>
              <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: C.card2, overflow: 'hidden' }}>{p != null ? <View style={{ width: `${Math.round(p * 100)}%`, height: 8, backgroundColor: p >= 0.5 ? C.mint : C.magenta }} /> : null}</View>
              <Text style={{ color: C.sub, width: 40, textAlign: 'right', fontSize: TYPE.sm }}>{p != null ? Math.round(p * 100) + '%' : ''}</Text>
              <Text style={{ color: C.dim, width: 64, textAlign: 'right', fontSize: TYPE.xs }}>{r.rec.pending ? `${r.rec.pending} to play` : r.rec.backfilled ? `✱${r.rec.backfilled}` : r.rec.picked ? `${r.rec.picked} picks` : ''}</Text>
            </Tap>
          );
        })}
      </Card>
    </>
  );
});
