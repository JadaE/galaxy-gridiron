import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Platform, Share } from 'react-native';
import { Tap, T } from '../../ui';
import { C, T as TYPE } from '../../theme';
import { sleeper } from '../../api';
import { Game, PickMap, grade, recStr, parseImport } from '../../picks/core';
import { REG_WEEKS } from '../../picks/espn';
import { parseNotes, ParseResult } from '../../picks/parse';
import { TEAMS } from '../../picks/teams';
import { Avatar, Btn, Sheet, input } from './shared';

const qp = (k: string) => (Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get(k) : null);

export const PASTE_DEMO = `Week 4
Browns ✅
Colts W
Pats over Bills
Bears
Jags ✔
Giants
Rams (L)
Packers vs Bucs - Packers
Ravens W
Cowboys ❌
Vikings
Chiefs over Raiders
49ers
Seahawks W
Panthers ✅
Saints
Week 4: 11-5 🙌
wk5: Bucs, Jags, Pack, Texans, bengals
Giants vs Commanders
random reminder: buy snacks`;

export function PasteSheet({ open, onClose, byWeek, curWeek, picks, onSave }: { open: boolean; onClose: () => void; byWeek: Record<number, Game[]>; curWeek: number; picks: PickMap; onSave: (r: ParseResult, dw: number) => void }) {
  const [text, setText] = useState(qp('pastedemo') ? PASTE_DEMO : '');
  const [dw, setDw] = useState(0);
  const defW = dw || Math.max(1, curWeek - 1);
  const res = useMemo(() => (text.trim() ? parseNotes(text, byWeek, defW) : null), [text, byWeek, defW]);
  const byW = useMemo(() => { const m: Record<number, ParseResult['matched']> = {}; res?.matched.forEach(x => (m[x.week] = m[x.week] || []).push(x)); return m; }, [res]);
  return (
    <Sheet open={open} onClose={onClose} title="📋 Paste from Notes">
      <Text style={T.sub}>Paste your picks the way you wrote them: team names, nicknames or abbreviations, one per line or comma-separated, with "Week 5" lines and W/L or ✅/❌ if you have them. Nothing is saved until you tap Save.</Text>
      <TextInput value={text} onChangeText={setText} multiline placeholder={'Week 5\nBucs ✅\nJags W\nPackers over Bears…'} placeholderTextColor={C.dim} style={[input, { minHeight: 120, maxHeight: 200, textAlignVertical: 'top' }]} autoCorrect={false} autoCapitalize="none" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <Text style={{ color: C.sub, fontSize: TYPE.sm }}>Lines before any "Week N" go to:</Text>
        {[defW - 1, defW, defW + 1].filter(w => w >= 1 && w <= REG_WEEKS).map(w => (
          <Tap key={w} onPress={() => setDw(w)} label={`Default to Week ${w}`} accessibilityState={{ selected: w === defW }} hitSlop={4} style={{ borderRadius: 10, borderWidth: 1, borderColor: w === defW ? C.mint : C.border, paddingHorizontal: 9, paddingVertical: 4, backgroundColor: w === defW ? C.mintSoft : 'transparent' }}>
            <Text style={{ color: w === defW ? C.mint : C.sub, fontWeight: '700', fontSize: TYPE.sm }}>Wk {w}</Text>
          </Tap>
        ))}
      </View>
      {res ? (
        <>
          <Text style={{ color: C.text, fontWeight: '900', marginTop: 4 }}>Preview: {res.matched.length} matched · {res.unmatched.length} not matched</Text>
          {Object.entries(byW).map(([w, list]) => {
            const r = { w: list.filter(x => byWeek[Number(w)]?.find(g => g.id === x.gameId)?.winner === x.team).length, l: list.filter(x => { const g = byWeek[Number(w)]?.find(y => y.id === x.gameId); return g?.state === 'post' && g.winner && g.winner !== x.team; }).length };
            return (
              <View key={w} style={{ backgroundColor: C.card, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: C.border, gap: 4 }}>
                <Text style={{ color: C.mint, fontWeight: '900' }}>Week {w} · {list.length} picks · graded {recStr(r)}</Text>
                {list.map(x => {
                  const g = byWeek[Number(w)]?.find(y => y.id === x.gameId);
                  const res_ = g ? grade(g, { team: x.team, week: x.week, at: 0, src: 'paste' }) : 'none';
                  const existing = picks[x.gameId];
                  return (
                    <View key={x.gameId} style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
                      <Text style={{ width: 18, color: res_ === 'W' ? C.green : res_ === 'L' ? C.red : C.dim, fontWeight: '900' }}>{res_ === 'W' ? '✓' : res_ === 'L' ? '✗' : '·'}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: C.text, fontSize: 12.5 }}><Text style={{ fontWeight: '800' }}>{TEAMS[x.team]?.name || x.team}</Text> over {TEAMS[x.opp]?.name || x.opp}  <Text style={{ color: C.dim }}>“{x.raw.slice(0, 32)}”</Text></Text>
                        {x.warn ? <Text style={{ color: C.gold, fontSize: TYPE.xs }}>⚠️ {x.warn}</Text> : null}
                        {existing && existing.team !== x.team ? <Text style={{ color: C.orange, fontSize: TYPE.xs }}>{existing.src === 'live' ? `keeps your in-app pick (${existing.team})` : `replaces ${existing.team}`}</Text> : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            );
          })}
          {res.unmatched.length ? (
            <View style={{ backgroundColor: C.card, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: C.red + '66', gap: 4 }}>
              <Text style={{ color: C.red, fontWeight: '900' }}>Not matched (won't be saved)</Text>
              {res.unmatched.map((u, i) => <Text key={i} style={{ color: C.sub, fontSize: TYPE.sm }}><Text style={{ color: C.text }}>Line {u.line}: “{u.raw.slice(0, 40)}”</Text> · {u.reason}</Text>)}
            </View>
          ) : null}
          {res.info.length ? <Text style={{ color: C.dim, fontSize: TYPE.xs }}>Skipped: {res.info.map(u => `line ${u.line} (${u.reason})`).join('; ')}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}><Btn label={`Save ${res.matched.length} picks`} disabled={!res.matched.length} onPress={() => onSave(res, defW)} /></View>
          <Text style={[T.sub, { textAlign: 'center' }]}>Saved picks for finished games are marked ✱ backfilled.</Text>
        </>
      ) : null}
    </Sheet>
  );
}

export function ExportSheet({ open, onClose, text, n }: { open: boolean; onClose: () => void; text: string; n: number }) {
  const [copied, setCopied] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title="⬆️ Export picks">
      <Text style={T.sub}>{n} picks as JSON. Share it to Notes, Drive or email as a backup; Import reads it back on any phone.</Text>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {Platform.OS !== 'web' || typeof navigator !== 'undefined' && (navigator as any).share ? <Btn label="Share…" onPress={() => Share.share({ message: text, title: 'Galaxy Gridiron picks' }).catch(() => {})} /> : null}
        {Platform.OS === 'web' ? <Btn alt label={copied ? 'Copied ✓' : 'Copy'} onPress={() => { (navigator as any).clipboard?.writeText(text).then(() => setCopied(true)).catch(() => setCopied(false)); }} /> : null}
        {Platform.OS === 'web' ? <Btn alt label="Download file" onPress={() => { try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = 'galaxy-gridiron-picks.json'; a.click(); } catch {} }} /> : null}
      </View>
      <TextInput value={text} editable={false} multiline style={[input, { fontSize: TYPE.xs, maxHeight: 260, fontFamily: Platform.OS === 'android' ? 'monospace' : undefined }]} selectTextOnFocus />
    </Sheet>
  );
}

export function ImportSheet({ open, onClose, onImport }: { open: boolean; onClose: () => void; onImport: (p: PickMap, mode: 'keep' | 'replace') => void }) {
  const [text, setText] = useState('');
  const r = useMemo(() => (text.trim() ? parseImport(text, new Set(Object.keys(TEAMS))) : null), [text]);
  return (
    <Sheet open={open} onClose={onClose} title="⬇️ Import picks">
      <Text style={T.sub}>Paste a Galaxy Gridiron picks export.</Text>
      <TextInput value={text} onChangeText={setText} multiline placeholder='{"app":"galaxy-gridiron-picks", …}' placeholderTextColor={C.dim} style={[input, { minHeight: 110, maxHeight: 220, textAlignVertical: 'top', fontSize: TYPE.sm }]} autoCorrect={false} autoCapitalize="none" />
      {r && !r.ok ? <Text style={{ color: C.red }}>{r.error}</Text> : null}
      {r && r.ok ? (
        <>
          <Text style={{ color: C.text }}>{Object.keys(r.picks).length} picks from {r.file.username} ({r.file.season}){r.skipped ? `, ${r.skipped} unreadable rows skipped` : ''}.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}><Btn label="Merge (keep mine)" onPress={() => onImport(r.picks, 'keep')} /><Btn alt label="Replace on conflict" onPress={() => onImport(r.picks, 'replace')} /></View>
        </>
      ) : null}
    </Sheet>
  );
}

export function JoinSheet({ open, onClose, defaultName, onJoin }: { open: boolean; onClose: () => void; defaultName: string; onJoin: (u: any) => void }) {
  const [name, setName] = useState(defaultName);
  const [u, setU] = useState<any>(null);
  const [st, setSt] = useState<{ busy?: boolean; err?: string }>({});
  useEffect(() => { setName(defaultName); setU(null); }, [defaultName, open]);
  const check = async () => {
    setSt({ busy: true }); setU(null);
    try { const x: any = await sleeper.user(name); if (!x?.user_id) throw new Error(); setU(x); setSt({}); } catch { setSt({ err: `No Sleeper user named "${name.trim()}"` }); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="🏆 Join the leaderboard">
      <Text style={T.sub}>Your Sleeper username (checked against Sleeper's public profile). Your picks will be shared under it.</Text>
      <TextInput value={name} onChangeText={t => { setName(t); setU(null); }} autoCapitalize="none" autoCorrect={false} style={input} onSubmitEditing={check} />
      {!u ? <View style={{ flexDirection: 'row' }}><Btn label={st.busy ? 'Checking…' : 'Check username'} onPress={check} disabled={!name.trim() || st.busy} /></View> : null}
      {st.err ? <Text style={{ color: C.red }}>{st.err}</Text> : null}
      {u ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.mint + '88' }}>
            <Avatar av={u.avatar} un={u.username || name} size={48} col={C.mint} />
            <View style={{ flex: 1 }}><Text style={{ color: C.text, fontWeight: '900', fontSize: TYPE.lg }}>{u.display_name || u.username}</Text><Text style={T.sub}>@{u.username}</Text></View>
          </View>
          <View style={{ flexDirection: 'row' }}><Btn label={`Join as ${u.display_name || u.username}`} onPress={() => onJoin(u)} /></View>
        </>
      ) : null}
      <Text style={[T.sub, { marginTop: 4 }]}>Please only use your own name. Your picks are shared only with people who have the leaderboard password.</Text>
    </Sheet>
  );
}
