import React from 'react';
import { View, Text, Image, Modal, ScrollView, KeyboardAvoidingView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useInsets, useBottomPad } from '../../safe';
import { Tap } from '../../ui';
import { C, T as TYPE } from '../../theme';
import { avatarUrl } from '../../api';

export type View_ = 'week' | 'record' | 'board';

const tz = 'America/Chicago';
export const dayKey = (t: number) => new Date(t).toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' });
export const timeOf = (t: number) => new Date(t).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }) + ' CT';
export const PALETTE = [C.mint, C.gold, C.magenta, '#5AB8FF', C.orange, C.pink, '#A3E635', '#B79CFF'];
export const logo = (abbr: string) => `https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/${abbr.toLowerCase()}.png`;
export const input = { backgroundColor: C.card, color: C.text, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border, fontSize: TYPE.md } as const;

export const Seg = React.memo(function Seg({ v, set }: { v: View_; set: (v: View_) => void }) {
  const it: [View_, string, string][] = [
    ['week', '🏈 Games', 'Games view'],
    ['record', '📈 My record', 'My record view'],
    ['board', '🏆 Leaderboard', 'Leaderboard view'],
  ];
  return (
    <View style={{ flexDirection: 'row', backgroundColor: C.card, borderRadius: 14, padding: 3, borderWidth: 1, borderColor: C.border }}>
      {it.map(([k, l, a11y]) => (
        <Tap key={k} onPress={() => set(k)} label={a11y} accessibilityState={{ selected: v === k }} hitSlop={2} style={{ flex: 1, borderRadius: 11, overflow: 'hidden' }}>
          {v === k ? <LinearGradient colors={[C.mint, C.purple]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ paddingVertical: 8, alignItems: 'center' }}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 12.5 }}>{l}</Text></LinearGradient>
            : <View style={{ paddingVertical: 8, alignItems: 'center' }}><Text style={{ color: C.sub, fontWeight: '700', fontSize: 12.5 }}>{l}</Text></View>}
        </Tap>
      ))}
    </View>
  );
});

export const Big = React.memo(function Big({ v, l, col }: { v: string; l: string; col?: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.card2, borderRadius: 12, padding: 10, alignItems: 'center' }}>
      <Text style={{ color: col || C.text, fontSize: 22, fontWeight: '900' }}>{v}</Text>
      <Text style={{ color: C.dim, fontSize: TYPE.xs, fontWeight: '700', marginTop: 2 }}>{l}</Text>
    </View>
  );
});

export const Avatar = React.memo(function Avatar({ av, un, size = 30, col }: { av?: string; un: string; size?: number; col?: string }) {
  return av ? <Image source={{ uri: avatarUrl(av) }} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: col || C.border }} />
    : <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: (col || C.purple) + '55', borderWidth: 2, borderColor: col || C.border, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.text, fontWeight: '900', fontSize: size * 0.42 }}>{un[0]?.toUpperCase()}</Text></View>;
});

export const Btn = React.memo(function Btn({ label, onPress, disabled, alt }: { label: string; onPress: () => void; disabled?: boolean; alt?: boolean }) {
  return (
    <Tap onPress={disabled ? undefined : onPress} label={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} hitSlop={4} style={{ borderRadius: 13, overflow: 'hidden', opacity: disabled ? 0.45 : 1, flex: 1 }}>
      {alt ? <View style={{ padding: 12, alignItems: 'center', borderWidth: 1, borderColor: C.mint, borderRadius: 13 }}><Text style={{ color: C.mint, fontWeight: '800' }}>{label}</Text></View>
        : <LinearGradient colors={[C.mint, C.purple]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ padding: 12, alignItems: 'center' }}><Text style={{ color: '#fff', fontWeight: '900' }}>{label}</Text></LinearGradient>}
    </Tap>
  );
});

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ins = useInsets();
  const padB = useBottomPad(18, true);
  return (
    <Modal visible={open} animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: 'rgba(3,5,15,0.6)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: C.bg2, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: C.border, maxHeight: '92%', marginTop: ins.top, paddingBottom: padB }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14, paddingBottom: 6 }}>
            <Text style={{ color: C.text, fontSize: 18, fontWeight: '900', flex: 1 }}>{title}</Text>
            <Tap onPress={onClose} label={`Close ${title}`} hitSlop={12}><Text style={{ color: C.text, fontSize: TYPE.xl }}>✕</Text></Tap>
          </View>
          <ScrollView contentContainerStyle={{ padding: 14, paddingTop: 4, gap: 10 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
