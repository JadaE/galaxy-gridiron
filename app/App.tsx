import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator, Modal, Platform, useWindowDimensions, ScrollView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useInsets } from './src/safe';
import Tutorial, { tutorialSeen } from './src/screens/Tutorial';
import InstallHint from './src/screens/InstallHint';
import { C } from './src/theme';
import { AppCtx, Stars, Tap } from './src/ui';
import { loadUser, loadLeagues, loadBundle, Bundle } from './src/model';
import { normalizeSleeperUsername, sleeperUsernameHint, isSleeperUserNotFound } from './src/username';
import { saveSetting, loadSetting } from './src/api';
import Home from './src/screens/Home';
import Matchup from './src/screens/Matchup';
import League from './src/screens/League';
import Pickups from './src/screens/Pickups';
import PlayoffRun from './src/screens/PlayoffRun';
import { PickupsPane } from './src/pickups';
import Chat from './src/screens/Chat';
import Videos from './src/screens/Videos';
import Picks from './src/screens/Picks';
import PlayerSheet from './src/screens/PlayerSheet';
import Settings from './src/screens/Settings';
import './src/ai/secure'; // installs encrypted device storage for the AI pairing token
import { checkForUpdate, dismissed, dismiss, UpdateInfo } from './src/update';
import { restoreOnStart, restoreMessage } from './src/picks/restore';
import { loadPicks, savePicks } from './src/picks/store';
import { loadWeek, nflNow } from './src/picks/espn';
import { getSecret } from './src/ai/secure';
import { startPickSync } from './src/picks/retry';
import { applyChip, loadChipState } from './src/tags/store';
import { consumeMatchupWeekRequest, matchupWeekRequest } from './src/matchupWeek';
import { flushTags } from './src/tags/sync';
import { restoreTagsOnStart, restoreTagsMessage, saveAndQueueTag, uploadLocalTags } from './src/tags/restore';

const TABS = [
  { k: 'Team', icon: '🏠', label: 'Team' },
  { k: 'Matchup', icon: '⚔️', label: 'Matchup' },
  { k: 'League', icon: '🏆', label: 'League' },
  { k: 'Pickups', icon: '🔄', label: 'Player pickups' },
  { k: 'Playoff', icon: '🏁', label: 'Playoff run' },
  { k: 'Picks', icon: '🎯', label: 'Picks' },
];
const qp = (k: string) => (Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get(k) : null);
const startTab = () => {
  const t = qp('tab') || 'Team';
  if (t === 'Waivers' || t === 'Trades') return 'Pickups';
  if (t === 'Playoff run' || t === 'PlayoffRun') return 'Playoff';
  return t;
};
const startPane = (): PickupsPane | 'default' | null => {
  const t = qp('tab');
  if (t === 'Waivers') return 'waivers';
  if (t === 'Trades') return 'trades';
  return null;
};

function Galaxy({ children }: { children: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  return (
    <LinearGradient colors={['#2A1B5E', '#0F1426', '#070B1C']} style={{ flex: 1 }}>
      <LinearGradient colors={['rgba(198,76,255,0.28)', 'transparent']} start={{ x: 1, y: 0 }} end={{ x: 0.2, y: 0.6 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <Stars w={width} h={height} n={90} seed={3} />
      {children}
    </LinearGradient>
  );
}

function Main() {
  const insets = useInsets();
  const [note, setNote] = useState('');
  const [phase, setPhase] = useState<'boot' | 'onboard' | 'loading' | 'ready' | 'error'>('boot');
  const [username, setUsername] = useState('');
  const [me, setMe] = useState<{ user_id: string; username: string; display_name?: string; avatar?: string } | null>(null);
  const [videos, setVideos] = useState(qp('videos') === '1');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [userId, setUserId] = useState('');
  const [leagues, setLeagues] = useState<any[]>([]);
  const [b, setB] = useState<Bundle | null>(null);
  const [tab, setTab] = useState(startTab());
  const [pickupsReq, setPickupsReq] = useState<PickupsPane | 'default' | null>(startPane());
  const [matchupWeekReq, setMatchupWeekReq] = useState<number | null>(null);
  const [matchupEpoch, setMatchupEpoch] = useState(0);
  const [player, setPlayer] = useState<string | null>(qp('player'));
  const [leagueModal, setLeagueModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pending, setPending] = useState<string | null>(qp('ask'));
  const [chatOpen, setChatOpen] = useState(!!qp('ask') || qp('tab') === 'Chat');
  const [tags, setTags] = useState<Record<string, 'never' | 'high'>>({});
  const [settings, setSettings] = useState<string | null>(qp('settings'));
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [tutorial, setTutorial] = useState<number | null>(qp('tutorial') ? Number(qp('tutorial')) - 1 : null);
  const checkUpdate = useCallback(async () => {
    try { const r = await checkForUpdate(false); if (r.info && (await dismissed()) < r.info.versionCode) setUpdate(r.info); } catch {}
  }, []);
  useEffect(() => { if (phase === 'ready') checkUpdate(); }, [phase]);
  // first run: show the tutorial once (web preview/screens with ?auto skip it unless ?tutorial=N)
  // new users see it before the username screen (its last step leads there); updating users see it once after loading
  useEffect(() => { if ((phase === 'ready' || phase === 'onboard') && !qp('auto')) tutorialSeen().then(seen => { if (!seen) setTutorial(0); }); }, [phase]);
  const leagueIdForTags = b?.league.league_id;
  const chipRef = useRef({ tags: {} as Record<string, 'never' | 'high'>, at: {} as Record<string, number>, ts: 0 });
  const tagFlushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!leagueIdForTags) return;
    loadChipState(leagueIdForTags).then(s => { chipRef.current = s; setTags(s.tags); });
  }, [leagueIdForTags]);
  const setTag = useCallback((id: string, t: 'never' | 'high' | null) => {
    if (!leagueIdForTags) return;
    const next = applyChip(chipRef.current, id, t);
    chipRef.current = next;
    setTags(next.tags);
    const who = me || { user_id: userId, username };
    void saveAndQueueTag(leagueIdForTags, { uid: who.user_id, username: who.username, av: (who as any).avatar }, next);
    if (tagFlushTimer.current) clearTimeout(tagFlushTimer.current);
    tagFlushTimer.current = setTimeout(() => { tagFlushTimer.current = null; void flushTags(); }, 2500);
  }, [leagueIdForTags, me, userId, username]);

  const loadSeq = useRef(0);
  const shownLeague = useRef<string | null>(null);
  shownLeague.current = b ? String(b.league.league_id) : null;
  const openLeague = useCallback(async (lid: string, uid: string, force = false) => {
    const seq = ++loadSeq.current;
    // Round-1 review: apply the partial Stage 1 bundle early only on initial load or a league switch.
    // A same-league refresh keeps the fully loaded league on screen until Stage 2 finishes.
    const showStage1Early = shownLeague.current !== String(lid);
    setMsg('Loading league…');
    saveSetting('league', lid);
    const bundle = await loadBundle(lid, uid, force, {
      onStage1: partial => {
        if (!showStage1Early || seq !== loadSeq.current) return;
        setB(partial);
        setPhase('ready');
      },
    });
    if (seq === loadSeq.current) {
      setB(bundle);
      setPhase('ready');
    }
  }, []);

  const start = useCallback(async (raw: string) => {
    const name = normalizeSleeperUsername(raw);
    if (!name) { setErr(sleeperUsernameHint('')); setPhase('error'); return; }
    try {
      setErr(''); setPhase('loading'); setMsg('Finding your Sleeper account…');
      const u = await loadUser(name);
      setUserId(u.user_id);
      setMe({ user_id: u.user_id, username: u.username || name, display_name: u.display_name, avatar: u.avatar || undefined });
      saveSetting('username', name);
      setMsg('Fetching your leagues…');
      const { leagues: ls } = await loadLeagues(u.user_id);
      if (!ls.length) throw new Error('No NFL leagues found for this user.');
      setLeagues(ls);
      const saved = qp('league') || (await loadSetting('league'));
      const pick = ls.find(l => l.league_id === saved) || ls.find(l => l.status !== 'complete') || ls[0];
      setMsg('Loading players & projections (first launch can take ~10s)…');
      await openLeague(pick.league_id, u.user_id);
      setPhase('ready');
      // v0.0.13: bring this user's shared picks back from the leaderboard (reinstall / new phone). Never re-shares them.
      (async () => {
        try {
          const n = await nflNow();
          const hadLocal = Object.keys(await loadPicks(u.user_id, n.season)).length > 0;
          const r = await restoreOnStart({ uid: u.user_id, username: u.username || name, display: u.display_name }, () => getSecret('lb_family'),
            { season: n.season, curWeek: n.week, load: () => loadPicks(u.user_id, n.season), save: p => savePicks(u.user_id, n.season, p), loadWeek: (s, w) => loadWeek(s, w) });
          const m = restoreMessage(r, hadLocal);
          if (m) { setNote(m); setTimeout(() => setNote(x => (x === m ? '' : x)), 6000); }
          // JC-109: restore 🔒/💎 trade chips for this Sleeper user, then back up any that were only on the phone.
          const tr = await restoreTagsOnStart({ uid: u.user_id, username: u.username || name, display: u.display_name, av: u.avatar || undefined }, () => getSecret('lb_family'));
          const tm = restoreTagsMessage(tr);
          if (tm && !m) { setNote(tm); setTimeout(() => setNote(x => (x === tm ? '' : x)), 6000); }
          const lid = (await loadSetting('league')) || pick.league_id;
          if (lid) {
            await uploadLocalTags({ uid: u.user_id, username: u.username || name, av: u.avatar || undefined }, lid);
            const s = await loadChipState(lid);
            chipRef.current = s;
            setTags(s.tags);
          }
        } catch {}
      })();
    } catch (e: any) { setErr(isSleeperUserNotFound(e) ? sleeperUsernameHint(name) : (e?.message || String(e))); setPhase('error'); }
  }, [openLeague]);

  useEffect(() => { (async () => { const saved = await loadSetting('username'); if (saved) { setUsername(saved); start(saved); } else if (qp('auto') && qp('user')) start(qp('user')!); else setPhase('onboard'); })(); }, []);

  // JC-38 / JC-60: retry unsent picks on launch, resume, and every few minutes — not only while the Picks tab is open.
  useEffect(() => {
    if (phase !== 'ready') return;
    const { stop } = startPickSync({ getKey: () => getSecret('lb_family'), onTick: () => { void flushTags(); } });
    return stop;
  }, [phase]);

  const refresh = useCallback(async () => {
    if (!b) return;
    setRefreshing(true);
    checkUpdate();
    try { const { leagues: ls } = await loadLeagues(userId, true); setLeagues(ls); await openLeague(b.league.league_id, userId, true); } catch {}
    setRefreshing(false);
  }, [b, userId]);

  if (phase !== 'ready' || !b) {
    return (
      <Galaxy>
        <StatusBar style="light" />
        {phase === 'onboard' ? <Tutorial visible={tutorial != null} signup startAt={tutorial || 0} onDone={() => setTutorial(null)} /> : null}
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 28 }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 46, textAlign: 'center' }}>🏈🪐</Text>
          <Text style={{ color: C.text, fontSize: 32, fontWeight: '900', textAlign: 'center', marginTop: 8 }}>Galaxy Gridiron</Text>
          <Text style={{ color: '#C9C3F5', textAlign: 'center', marginTop: 6 }}>Your Sleeper leagues, at a glance</Text>
          {phase === 'onboard' || phase === 'error' ? (
            <View style={{ marginTop: 34, gap: 12 }}>
              <InstallHint />
              <Text style={{ color: C.sub, fontSize: 12, fontWeight: '700' }}>SLEEPER USERNAME</Text>
              <TextInput value={username} onChangeText={setUsername} placeholder="Your Sleeper username" placeholderTextColor={C.dim} autoFocus={tutorial == null} autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => start(username)}
                style={{ backgroundColor: 'rgba(22,28,51,0.9)', color: C.text, borderRadius: 14, padding: 14, fontSize: 17, borderWidth: 1, borderColor: C.border }} />
              <Tap onPress={() => normalizeSleeperUsername(username) && start(username)} label="Launch Galaxy Gridiron" style={{ borderRadius: 14, overflow: 'hidden', opacity: normalizeSleeperUsername(username) ? 1 : 0.5 }}>
                <LinearGradient colors={[C.mint, C.purple]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ padding: 15, alignItems: 'center' }}>
                  <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>Launch 🚀</Text>
                </LinearGradient>
              </Tap>
              {err ? <Text style={{ color: C.red, textAlign: 'center' }}>{err}</Text> : null}
              <Text style={{ color: C.dim, fontSize: 12, textAlign: 'center' }}>Read-only. No password needed. This app can't change anything in your leagues.</Text>
            </View>
          ) : (
            <View style={{ marginTop: 40, alignItems: 'center', gap: 12 }}>
              <ActivityIndicator color={C.mint} size="large" />
              <Text style={{ color: C.sub }}>{msg}</Text>
            </View>
          )}
        </ScrollView>
      </Galaxy>
    );
  }

  // One PlayerSheet element, mounted in exactly one place: inside the chat Modal while chat is open, at the root otherwise.
  const playerSheet = <PlayerSheet id={videos ? null : player} onClose={() => setPlayer(null)} />;
  const ctx = {
    b, refreshing, refresh, leagues, openPlayer: setPlayer, openLeagues: () => setLeagueModal(true),
    go: (next: string, week?: number) => {
      if (next === 'Waivers') { setPickupsReq('waivers'); setTab('Pickups'); return; }
      if (next === 'Trades') { setPickupsReq('trades'); setTab('Pickups'); return; }
      if (next === 'Playoff run' || next === 'PlayoffRun') { setTab('Playoff'); return; }
      if (next === 'Matchup') setMatchupWeekReq(matchupWeekRequest(week));
      setTab(next);
    },
    ask: (q: string) => { setPending(q); setChatOpen(true); },
    openChat: (q?: string) => { if (q) setPending(q); setChatOpen(true); },
    tags, setTag,
    me: me || { user_id: userId, username },
    openVideos: () => setVideos(true),
    openSettings: (sec?: string) => setSettings(sec || 'all'),
    openTutorial: () => { setSettings(null); setTutorial(0); },
    tab,
    update, dismissUpdate: () => { if (update) dismiss(update.versionCode); setUpdate(null); }, checkUpdate,
    selectLeague: async (lid: string) => { setPickupsReq('default'); setMatchupWeekReq(consumeMatchupWeekRequest()); setRefreshing(true); try { await openLeague(lid, userId); } catch (e) {} setRefreshing(false); },
  };
  return (
    <AppCtx.Provider value={ctx}>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style="light" />
        <View style={{ flex: 1 }}>
          {tab === 'Team' && <Home />}
          {tab === 'Matchup' && <Matchup key={`${b.league.league_id}-${matchupEpoch}`} requestedWeek={matchupWeekReq} onRequestedWeekApplied={() => setMatchupWeekReq(consumeMatchupWeekRequest())} />}
          {tab === 'League' && <League />}
          {tab === 'Pickups' && <Pickups key={b.league.league_id} requested={pickupsReq} />}
          {tab === 'Playoff' && <PlayoffRun key={b.league.league_id} />}
          {tab === 'Picks' && <Picks key={userId} />}
        </View>
        <View style={{ flexDirection: 'row', backgroundColor: '#0A0E1F', borderTopWidth: 1, borderTopColor: C.border, paddingBottom: Math.max(insets.bottom, 6), paddingTop: 6 }}>
          {TABS.map(t => {
            const on = tab === t.k;
            return (
              <Tap key={t.k} onPress={() => { if (t.k === 'Pickups') setPickupsReq('default'); if (t.k === 'Matchup') { setMatchupWeekReq(consumeMatchupWeekRequest()); if (tab === 'Matchup') setMatchupEpoch(e => e + 1); } setTab(t.k); }} label={`${t.label} tab`} accessibilityState={{ selected: on }} hitSlop={4} style={{ flex: 1, alignItems: 'center', paddingVertical: 2 }}>
                <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 14, backgroundColor: on ? C.mintSoft : 'transparent' }}>
                  <Text style={{ fontSize: 18, opacity: on ? 1 : 0.55 }}>{t.icon}</Text>
                </View>
                <Text style={{ color: on ? C.mint : C.dim, fontSize: 9.5, fontWeight: on ? '800' : '600', marginTop: 1, textAlign: 'center', lineHeight: 11 }} numberOfLines={2}>{t.label}</Text>
              </Tap>
            );
          })}
        </View>
        {note ? <Tap onPress={() => setNote('')} label="Dismiss notification" style={{ position: 'absolute', left: 20, right: 20, bottom: Math.max(insets.bottom, 6) + 140, backgroundColor: C.card2, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.mint + '88' }}><Text style={{ color: C.text, textAlign: 'center', fontSize: 13 }}>{note}</Text></Tap> : null}
        {refreshing ? <View style={{ position: 'absolute', top: 40, right: 16 }}><ActivityIndicator color={C.mint} /></View> : null}
        <Tap onPress={() => setChatOpen(true)} label="Open Fantasy Football Chat" style={{ position: 'absolute', right: 16, bottom: Math.max(insets.bottom, 6) + 72, borderRadius: 28, overflow: 'hidden', elevation: 6, shadowColor: C.purple, shadowOpacity: 0.6, shadowRadius: 10 }}>
          <LinearGradient colors={[C.mint, C.purple]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 24 }}>💬</Text>
          </LinearGradient>
        </Tap>
        <Modal visible={chatOpen} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setChatOpen(false)}>
          <AppCtx.Provider value={ctx}>
            <Chat pending={pending} clearPending={() => setPending(null)} onClose={() => setChatOpen(false)} />
            {/* On iOS a root Modal can't present over the open chat Modal, so the one PlayerSheet renders here while chat is open. */}
            {chatOpen ? playerSheet : null}
          </AppCtx.Provider>
        </Modal>
        {chatOpen ? null : playerSheet}
        <Modal visible={videos} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setVideos(false)}>
          <AppCtx.Provider value={ctx}><Videos onClose={() => setVideos(false)} /></AppCtx.Provider>
        </Modal>
        <Modal visible={!!settings} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setSettings(null)}>
          <AppCtx.Provider value={ctx}><Settings section={settings || undefined} onClose={() => setSettings(null)} /></AppCtx.Provider>
        </Modal>
        <Tutorial visible={tutorial != null} startAt={tutorial || 0} onDone={() => setTutorial(null)} />
        <Modal visible={leagueModal} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setLeagueModal(false)}>
          <Tap onPress={() => setLeagueModal(false)} label="Close league picker" pressedOpacity={1} hitSlop={0} style={{ flex: 1, backgroundColor: 'rgba(3,5,15,0.7)', justifyContent: 'center', padding: 24 }}>
            <View style={{ backgroundColor: C.bg2, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.border }}>
              <Text style={{ color: C.text, fontSize: 18, fontWeight: '800', marginBottom: 10 }}>Your leagues</Text>
              <ScrollView style={{ maxHeight: 400 }}>
                {leagues.map(l => {
                  const on = l.league_id === b.league.league_id;
                  return (
                    <Tap key={l.league_id} onPress={() => { setLeagueModal(false); ctx.selectLeague(l.league_id); }} label={`Select league ${l.name} ${l.season}`} accessibilityState={{ selected: on }} hitSlop={2} style={{ padding: 12, borderRadius: 12, marginBottom: 6, backgroundColor: on ? C.mintSoft : C.card, borderWidth: 1, borderColor: on ? C.mint : C.border }}>
                      <Text style={{ color: on ? C.mint : C.text, fontWeight: '700' }}>{l.name}</Text>
                      <Text style={{ color: C.sub, fontSize: 12 }}>{l.season} · {l.total_rosters} teams · {l.status === 'complete' ? 'Past season' : 'In season'}</Text>
                    </Tap>
                  );
                })}
              </ScrollView>
              <Tap onPress={() => { setLeagueModal(false); setSettings('all'); }} label="Open settings, updates, and AI" style={{ marginTop: 6, padding: 8 }}>
                <Text style={{ color: C.mint, textAlign: 'center', fontSize: 13, fontWeight: '700' }}>⚙️ Settings · updates · AI</Text>
              </Tap>
              <Tap onPress={async () => { setLeagueModal(false); await saveSetting('username', ''); await saveSetting('league', ''); setB(null); setPhase('onboard'); }} label="Switch Sleeper user" style={{ marginTop: 6, padding: 8 }}>
                <Text style={{ color: C.dim, textAlign: 'center', fontSize: 12 }}>Switch Sleeper user</Text>
              </Tap>
            </View>
          </Tap>
        </Modal>
      </View>
    </AppCtx.Provider>
  );
}

export default function App() {
  return <SafeAreaProvider><Main /></SafeAreaProvider>;
}
