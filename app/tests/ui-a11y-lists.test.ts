// JC-408: UI virtualization, split Picks components, a11y (<Tap>, type scale, WCAG contrast), and glob test runner.
// Mock data only. Run: npx tsx --require ./tests/rn-shim.cjs tests/ui-a11y-lists.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { C, T } from '../src/theme';

let pass = 0, fail = 0;
const t = async (name: string, fn: () => any) => {
  try { await fn(); pass++; console.log('  ✓', name); }
  catch (e: any) { fail++; console.log('  ✗', name, '\n     ', e?.stack || e?.message || e); }
};

const appDir = path.resolve(__dirname, '..');
const src = (rel: string) => fs.readFileSync(path.join(appDir, rel), 'utf8');

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  assert.equal(h.length, 6, 'Expected 6-digit hex color, got ' + hex);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'node_modules' || ent.name === 'dist') continue;
      walkTsx(full, out);
    } else if (ent.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

(async () => {
  console.log('JC-408: GG UI virtualization, split Picks, a11y, and glob runner');

  await t('M5: C.sub meets WCAG AA (>= 4.5:1) against C.bg, C.card, and C.card2', () => {
    for (const [name, bg] of [['C.bg', C.bg], ['C.card', C.card], ['C.card2', C.card2]] as const) {
      const r = contrastRatio(C.sub, bg);
      assert.ok(r >= 4.5, 'C.sub vs ' + name + ' contrast ' + r.toFixed(2) + ' < 4.5');
    }
  });

  await t('M5: C.dim meets WCAG AA (>= 4.5:1) against C.bg, C.card, and C.card2', () => {
    for (const [name, bg] of [['C.bg', C.bg], ['C.card', C.card], ['C.card2', C.card2]] as const) {
      const r = contrastRatio(C.dim, bg);
      assert.ok(r >= 4.5, 'C.dim vs ' + name + ' contrast ' + r.toFixed(2) + ' < 4.5');
    }
  });

  await t('M5: C.text meets WCAG AAA (>= 7:1) against C.bg and C.card', () => {
    assert.ok(contrastRatio(C.text, C.bg) >= 7.0);
    assert.ok(contrastRatio(C.text, C.card) >= 7.0);
  });

  await t('M5: theme.ts exports monotonic type scale T (xs..xxl) adopted by ui.tsx', () => {
    const vals = [T.xs, T.sm, T.md, T.lg, T.xl, T.xxl];
    for (let i = 1; i < vals.length; i++) {
      assert.ok(vals[i] > vals[i - 1], 'Expected T scale strictly increasing');
    }
    const ui = src('src/ui.tsx');
    assert.ok(ui.includes('T as TYPE'));
    assert.ok(ui.includes('TYPE.md'));
    assert.ok(ui.includes('TYPE.sm'));
    assert.ok(ui.includes('TYPE.xs'));
  });

  await t('M5: shared <Tap> wrapper sets accessibilityRole="button" and enforces label', () => {
    const ui = src('src/ui.tsx');
    assert.ok(ui.includes('export function Tap('));
    assert.ok(ui.includes("accessibilityRole = 'button'"));
    assert.ok(ui.includes('accessibilityLabel={accessibilityLabel ?? label}'));
  });

  await t('M5: all interactive Pressable controls migrated to <Tap> (or explicitly labelled in Info.tsx)', () => {
    const files = walkTsx(appDir);
    const bad: string[] = [];
    for (const f of files) {
      const rel = path.relative(appDir, f);
      const code = fs.readFileSync(f, 'utf8');
      if (rel === 'src/ui.tsx') continue;
      if (rel === 'src/screens/Info.tsx') {
        const matches = code.split('\n').filter(l => l.includes('<Pressable'));
        assert.ok(matches.length > 0);
        for (const m of matches) {
          assert.ok(m.includes('accessibilityRole="button"'), 'Info.tsx Pressable missing role');
          assert.ok(m.includes('accessibilityLabel='), 'Info.tsx Pressable missing label');
        }
        continue;
      }
      if (/<Pressable\b/.test(code)) bad.push(rel);
    }
    assert.deepEqual(bad, [], 'Found unmigrated <Pressable> in: ' + bad.join(', '));
  });

  await t('M4: ScreenList uses FlatList with RefreshControl; Waivers and Trades use ScreenList without nested ScrollView', () => {
    const ui = src('src/ui.tsx');
    const waivers = src('src/screens/Waivers.tsx');
    const trades = src('src/screens/Trades.tsx');
    const pickups = src('src/screens/Pickups.tsx');
    assert.ok(ui.includes('export function ScreenList<'));
    assert.ok(ui.includes('<FlatList'));
    assert.ok(waivers.includes('<ScreenList'));
    assert.ok(trades.includes('<ScreenList'));
    assert.ok(!/<Screen\b/.test(pickups), 'Pickups.tsx should not wrap virtualized Waivers/Trades in a ScrollView Screen');
  });

  await t('M4: Picks.tsx is split into memoized subcomponents and virtualizes the leaderboard with FlatList', () => {
    const picks = src('src/screens/Picks.tsx');
    const lb = src('src/screens/picks/Leaderboard.tsx');
    const gc = src('src/screens/picks/GameCard.tsx');
    const wv = src('src/screens/picks/WeekView.tsx');
    const rv = src('src/screens/picks/RecordView.tsx');
    const sh = src('src/screens/picks/Sheets.tsx');

    assert.ok(picks.split('\n').length < 300, 'Picks.tsx should be a focused orchestrator (<300 lines)');
    assert.ok(lb.includes('<FlatList'));
    assert.ok(lb.includes('React.memo'));
    assert.ok(gc.includes('React.memo'));
    assert.ok(wv.includes('React.memo'));
    assert.ok(rv.includes('React.memo'));
    assert.ok(sh.includes('export function PasteSheet'));
    assert.ok(picks.includes("export { PASTE_DEMO, ExportSheet, ImportSheet } from './picks/Sheets'"));
  });

  await t('M4: TeamBtn has descriptive accessibilityLabel naming team, side, and status', () => {
    const gc = src('src/screens/picks/GameCard.tsx');
    assert.ok(gc.includes('Pick $' + '{t.short}'));
    assert.ok(gc.includes('accessibilityState={{ selected: mine'));
  });

  await t('L4: package.json uses glob runner tests/run-all.mjs instead of && chain', () => {
    const pkg = JSON.parse(src('package.json'));
    assert.equal(pkg.scripts.test, 'node tests/run-all.mjs');
    assert.ok(!pkg.scripts.test.includes('&&'), 'test script should not be an && chain');
    const runner = src('tests/run-all.mjs');
    assert.ok(runner.includes("endsWith('.test.ts')"));
  });

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
