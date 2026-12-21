import React, { createContext, useContext, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, Image, Pressable, ScrollView, FlatList, RefreshControl,
  ActivityIndicator, useWindowDimensions, type PressableProps, type FlatListProps,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { useInsets as useSafeAreaInsets } from './safe';
import { C, T as TYPE, posColor, titleSize } from './theme';
import { Bundle, pname, ppos } from './model';
import { headshot } from './api';
import { InfoButton, InfoKey } from './screens/Info';

export type Ctx = { b: Bundle; refreshing: boolean; refresh: () => void; openPlayer: (id: string) => void; openLeagues: () => void; go: (tab: string, week?: number) => void; ask: (q: string) => void; leagues: any[]; selectLeague: (id: string) => void; tags: Record<string, 'never' | 'high'>; setTag: (id: string, t: 'never' | 'high' | null) => void; openChat: (q?: string) => void; openSettings: (section?: string) => void; update: import('./update').UpdateInfo | null; dismissUpdate: () => void; checkUpdate: () => void; me: { user_id: string; username: string; display_name?: string; avatar?: string }; openVideos: () => void; openTutorial: () => void; tab: string };
export const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

export type TapProps = Omit<PressableProps, 'accessibilityLabel'> & (
  | { label: string; accessibilityLabel?: string }
  | { label?: string; accessibilityLabel: string }
) & { pressedOpacity?: number };

/** Shared accessible button wrapper: enforces role="button", a spoken label, hitSlop, and pressed feedback. */
export function Tap({
  label,
  accessibilityLabel,
  accessibilityRole = 'button',
  hitSlop = 6,
  pressedOpacity = 0.72,
  style,
  ...rest
}: TapProps) {
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={hitSlop}
      style={state => [
        typeof style === 'function' ? style(state) : style,
        state.pressed && pressedOpacity < 1 ? { opacity: pressedOpacity } : null,
      ]}
      {...rest}
    />
  );
}

export function Stars({ w, h, n = 40, seed = 7 }: { w: number; h: number; n?: number; seed?: number }) {
  const stars = useMemo(() => {
    let s = seed; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: n }, () => ({ x: rnd() * w, y: rnd() * h, r: rnd() * 1.3 + 0.3, o: rnd() * 0.7 + 0.25 }));
  }, [w, h, n, seed]);
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill as any} pointerEvents="none">
      {stars.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={p.r} fill="#fff" opacity={p.o} />)}
    </Svg>
  );
}

export function Header({ title, subtitle, right, pill, info }: { title: string; subtitle?: string; right?: React.ReactNode; pill?: string; info?: InfoKey }) {
  const { width } = useWindowDimensions();
  const { b, openLeagues } = useApp();
  const insets = useSafeAreaInsets();
  // v0.0.12: the header grows with its content + the status-bar inset; the stars fill whatever height it ends up with
  // (it used to draw a fixed 130 px starfield, and cards below could ride up over the purple header).
  const [hh, setHh] = useState(160);
  return (
    <LinearGradient colors={['#2A1B5E', '#151A3A', C.bg]} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={[s.header, { paddingTop: Math.max(44, insets.top + 14) }]}
      onLayout={e => { const h = Math.ceil(e.nativeEvent.layout.height); if (Math.abs(h - hh) > 2) setHh(h); }}>
      <LinearGradient colors={['rgba(198,76,255,0.35)', 'rgba(198,76,255,0)']} start={{ x: 1, y: 0 }} end={{ x: 0.3, y: 0.9 }} style={StyleSheet.absoluteFill} />
      <Stars w={width} h={hh} />
      {pill ? <View style={s.leaguePill}><Text style={s.leaguePillTxt} numberOfLines={1}>{pill}</Text></View> : (
      <Tap onPress={openLeagues} label={`Switch league, current ${b.league.name} ${b.season}`} style={s.leaguePill}>
        <Text style={s.leaguePillTxt} numberOfLines={1}>{b.league.name} · {b.season}{b.isPast ? ' (past)' : ''} ▾</Text>
      </Tap>)}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Text style={[s.title, { flexShrink: 1, fontSize: titleSize(width) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{title}</Text>{info ? <InfoButton k={info} /> : null}</View>
          {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    </LinearGradient>
  );
}

function LoadingMoreBanner({ show }: { show?: boolean }) {
  if (!show) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.mint + '55' }}>
      <ActivityIndicator size="small" color={C.mint} />
      <Text style={{ color: C.sub, fontSize: TYPE.sm }}>Loading league history & trends…</Text>
    </View>
  );
}

export function Screen({ title, subtitle, children, right, info }: { title: string; subtitle?: string; children: React.ReactNode; right?: React.ReactNode; info?: InfoKey }) {
  const { b, refreshing, refresh } = useApp();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 28 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.mint} colors={[C.mint]} progressBackgroundColor={C.card} />}>
      <Header title={title} subtitle={subtitle} right={right} info={info} />
      <View style={{ paddingHorizontal: 14, gap: 12, marginTop: 2 }}>
        <LoadingMoreBanner show={b?.loadingMore} />
        {children}
      </View>
    </ScrollView>
  );
}

export type ScreenHeaderProps = {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  info?: InfoKey;
  topContent?: React.ReactNode;
};

/** Virtualized counterpart to Screen: uses a root FlatList so long lists never nest inside a vertical ScrollView. */
export function ScreenList<ItemT>({
  title,
  subtitle,
  right,
  info,
  topContent,
  header,
  footer,
  data,
  renderItem,
  keyExtractor,
  empty,
  listProps,
}: ScreenHeaderProps & {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  data: readonly ItemT[];
  renderItem: FlatListProps<ItemT>['renderItem'];
  keyExtractor: (item: ItemT, index: number) => string;
  empty?: React.ReactNode;
  listProps?: Partial<FlatListProps<ItemT>>;
}) {
  const { b, refreshing, refresh } = useApp();
  return (
    <FlatList
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingBottom: 28 }}
      data={data}
      renderItem={infoItem => (
        <View style={{ paddingHorizontal: 14 }}>
          {renderItem ? renderItem(infoItem) : null}
        </View>
      )}
      keyExtractor={keyExtractor}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.mint} colors={[C.mint]} progressBackgroundColor={C.card} />}
      ListHeaderComponent={
        <View>
          <Header title={title} subtitle={subtitle} right={right} info={info} />
          <View style={{ paddingHorizontal: 14, gap: 12, marginTop: 2 }}>
            <LoadingMoreBanner show={b?.loadingMore} />
            {topContent}
            {header}
          </View>
        </View>
      }
      ListEmptyComponent={empty ? <View style={{ paddingHorizontal: 14 }}>{empty}</View> : undefined}
      ListFooterComponent={footer ? <View style={{ paddingHorizontal: 14, gap: 12, marginTop: 12 }}>{footer}</View> : undefined}
      initialNumToRender={10}
      windowSize={7}
      removeClippedSubviews={false}
      {...listProps}
    />
  );
}

export function Card({ title, emoji, children, accent, right, style }: { title?: string; emoji?: string; children: React.ReactNode; accent?: string; right?: React.ReactNode; style?: any }) {
  return (
    <View style={[s.card, accent ? { borderColor: accent + '66' } : null, style]}>
      {accent ? <LinearGradient colors={[accent + '30', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} /> : null}
      {title ? (
        <View style={s.cardHead}>
          <Text style={s.cardTitle}>{emoji ? emoji + '  ' : ''}{title}</Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Pos({ p }: { p: string }) {
  const c = posColor(p);
  return <View style={[s.pos, { backgroundColor: c + '26', borderColor: c + '88' }]}><Text style={[s.posTxt, { color: c }]}>{p}</Text></View>;
}

export function Inj({ i }: { i?: string }) {
  if (!i) return null;
  const bad = ['IR', 'Out', 'NA', 'Sus', 'PUP'].includes(i);
  const col = bad ? C.red : i === 'Doubtful' ? C.orange : C.gold;
  const short = ({ Questionable: 'Q', Doubtful: 'D', Out: 'OUT', Sus: 'SUS' } as any)[i] || i;
  return <View style={[s.inj, { backgroundColor: col + '22', borderColor: col }]}><Text style={[s.injTxt, { color: col }]}>{short}</Text></View>;
}

export function Head({ id, size = 34 }: { id: string; size?: number }) {
  return <Image source={{ uri: headshot(id) }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.card2 }} />;
}

export function PlayerRow({ id, slot, right, sub, dim }: { id: string; slot?: string; right?: React.ReactNode; sub?: string; dim?: boolean }) {
  const { b, openPlayer } = useApp();
  const pl = b.players[id];
  if (!id || id === '0') return (
    <View style={s.prow}>{slot ? <Text style={s.slot}>{slot}</Text> : null}<Text style={{ color: C.dim, flex: 1 }}>Empty</Text></View>
  );
  const name = pname(b, id);
  return (
    <Tap onPress={() => openPlayer(id)} label={`Open player ${name}`} hitSlop={2} pressedOpacity={0.6} style={[s.prow, dim && { opacity: 0.55 }]}>
      {slot ? <Text style={s.slot}>{slot}</Text> : null}
      <Head id={id} />
      <View style={{ flex: 1, marginLeft: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={s.pname} numberOfLines={1}>{name}</Text>
          <Inj i={pl?.i} />
          <TagBadge id={id} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
          <Pos p={ppos(b, id)} />
          <Text style={s.psub} numberOfLines={1}>{pl?.t || 'FA'}{sub ? ' · ' + sub : ''}</Text>
        </View>
      </View>
      {right}
    </Tap>
  );
}

export function Stat({ label, value, color, small }: { label: string; value: string; color?: string; small?: string }) {
  return (
    <View style={s.stat}>
      <Text style={[s.statV, color ? { color } : null]}>{value}{small ? <Text style={s.statSmall}> {small}</Text> : null}</Text>
      <Text style={s.statL}>{label}</Text>
    </View>
  );
}

export function Chip({ label, onPress, active }: { label: string; onPress?: () => void; active?: boolean }) {
  return (
    <Tap onPress={onPress} label={label} accessibilityState={{ selected: !!active }} pressedOpacity={0.7} style={[s.chip, active && s.chipOn]}>
      <Text style={[s.chipTxt, active && { color: C.bg }]}>{label}</Text>
    </Tap>
  );
}

export function TagChips({ id, compact }: { id: string; compact?: boolean }) {
  const { tags, setTag } = useApp();
  const t = tags[id];
  const chip = (k: 'never' | 'high', label: string, a11y: string, col: string) => (
    <Tap key={k} onPress={() => setTag(id, t === k ? null : k)} label={a11y} accessibilityState={{ selected: t === k }} hitSlop={6}
      style={{ borderRadius: 12, borderWidth: 1, borderColor: t === k ? col : C.border, backgroundColor: t === k ? col + '33' : 'transparent', paddingHorizontal: compact ? 6 : 9, paddingVertical: compact ? 3 : 5 }}>
      <Text style={{ color: t === k ? col : C.dim, fontSize: compact ? TYPE.xs : TYPE.sm, fontWeight: '700' }}>{label}</Text>
    </Tap>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 5 }}>
      {chip('never', compact ? '🔒' : '🔒 Will not trade', t === 'never' ? 'Remove will not trade tag' : 'Tag as will not trade', C.red)}
      {chip('high', compact ? '💎' : '💎 High value', t === 'high' ? 'Remove high value tag' : 'Tag as high value', C.gold)}
    </View>
  );
}

export function TagBadge({ id }: { id: string }) {
  const { tags } = useApp();
  const t = tags[id];
  if (!t) return null;
  return <Text style={{ fontSize: TYPE.xs }}>{t === 'never' ? '🔒' : '💎'}</Text>;
}

export const T = {
  body: { color: C.text, fontSize: TYPE.md, lineHeight: 20 } as const,
  sub: { color: C.sub, fontSize: TYPE.sm, lineHeight: 17 } as const,
  big: { color: C.text, fontSize: 28, fontWeight: '800' } as const,
};

export const s = StyleSheet.create({
  header: { paddingTop: 44, paddingHorizontal: 16, paddingBottom: 20, overflow: 'hidden' },
  leaguePill: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.08)', borderColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5, marginBottom: 10, maxWidth: '90%' },
  leaguePillTxt: { color: C.text, fontSize: TYPE.sm, fontWeight: '600' },
  title: { color: C.text, fontSize: TYPE.xxl, fontWeight: '800', letterSpacing: 0.3 },
  subtitle: { color: '#C9C3F5', fontSize: 13, marginTop: 3 },
  card: { backgroundColor: C.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  cardTitle: { color: C.text, fontSize: 15, fontWeight: '700', flexShrink: 1, paddingRight: 8 },
  pos: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, borderWidth: 1 },
  posTxt: { fontSize: 10, fontWeight: '800' },
  inj: { paddingHorizontal: 4, borderRadius: 4, borderWidth: 1 },
  injTxt: { fontSize: 9, fontWeight: '800' },
  prow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7 },
  slot: { width: 40, color: C.dim, fontSize: TYPE.xs, fontWeight: '700' },
  pname: { color: C.text, fontSize: TYPE.md, fontWeight: '600', flexShrink: 1 },
  psub: { color: C.sub, fontSize: TYPE.xs, flexShrink: 1 },
  stat: { flex: 1, alignItems: 'center' },
  statV: { color: C.text, fontSize: TYPE.xl, fontWeight: '800' },
  statSmall: { fontSize: TYPE.xs, color: C.sub, fontWeight: '600' },
  statL: { color: C.sub, fontSize: TYPE.xs, marginTop: 2 },
  chip: { borderRadius: 18, borderWidth: 1, borderColor: C.mint + '88', paddingHorizontal: 12, paddingVertical: 7, backgroundColor: C.mintSoft },
  chipOn: { backgroundColor: C.mint },
  chipTxt: { color: C.mint, fontSize: 12.5, fontWeight: '700' },
});
