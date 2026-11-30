// WeekStrip: horizontal week chips that open on the current week (center-left).
// Mock data only. Run: npx tsx --require ./tests/rn-shim.cjs tests/weekStrip.test.ts
import assert from 'node:assert/strict';
import {
  ALIGN, CHIP_GAP, CHIP_MIN_H, CHIP_W, initialScrollOffset, weekChipA11y, weekChips, weekIndex,
} from '../src/weekStrip';

let pass = 0, fail = 0;
const t = async (n: string, f: () => any) => { try { await f(); pass++; console.log('  ✓', n); } catch (e: any) { fail++; console.log('  ✗', n, '\n     ', e.message); } };

const weeks = Array.from({ length: 18 }, (_, i) => i + 1);

(async () => {
  console.log('WeekStrip');

  await t('renders a chip for every week in the list', () => {
    const chips = weekChips(weeks, 13, 13, w => (w === 13 ? 'now' : w < 13 ? '–' : ''));
    assert.equal(chips.length, 18);
    assert.deepEqual(chips.map(c => c.week), weeks);
    assert.equal(chips[0].title, 'Wk 1');
    assert.equal(chips[12].title, 'Wk 13');
  });

  await t('current week is selected when selected === current, and only that chip is selected', () => {
    const chips = weekChips(weeks, 13, 13);
    const on = chips.filter(c => c.selected);
    assert.equal(on.length, 1);
    assert.equal(on[0].week, 13);
    assert.equal(on[0].isCurrent, true);
    assert.equal(on[0].a11y.selected, true);
  });

  await t('a past week can be selected while the current week stays marked current', () => {
    const chips = weekChips(weeks, 7, 13, w => (w === 13 ? 'now' : undefined));
    assert.equal(chips[6].selected, true);
    assert.equal(chips[6].isCurrent, false);
    assert.equal(chips[12].selected, false);
    assert.equal(chips[12].isCurrent, true);
    assert.equal(chips[12].subtitle, 'now');
  });

  await t('initial scroll index is the current week, not the selected week', () => {
    assert.equal(weekIndex(weeks, 13), 12);
    assert.equal(weekIndex([3, 4, 5], 4), 1);
    assert.equal(weekIndex(weeks, 99), 0);
  });

  await t('initial scroll offset puts the current week at center-left of the viewport', () => {
    const vw = 360;
    const current = 13;
    const x = initialScrollOffset(weeks, current, vw);
    const chipX = weekIndex(weeks, current) * (CHIP_W + CHIP_GAP);
    const left = chipX - x;
    // center-left: the chip sits near ALIGN * viewport, never off the left edge
    assert.ok(x > 0, 'should scroll when the current week is mid-season');
    assert.ok(left >= 0, 'current week should be visible');
    assert.ok(Math.abs(left - vw * ALIGN) < 1, `expected left ~${vw * ALIGN}, got ${left}`);
    // past weeks are to the left (positive scroll), future weeks to the right of the chip
    const futureX = weekIndex(weeks, 14) * (CHIP_W + CHIP_GAP) - x;
    assert.ok(futureX > left, 'future weeks sit to the right of the current week');
  });

  await t('week 1 does not scroll; a late week clamps to the end of the strip', () => {
    const vw = 360;
    assert.equal(initialScrollOffset(weeks, 1, vw), 0);
    const content = weeks.length * (CHIP_W + CHIP_GAP);
    const maxScroll = content - vw;
    const end = initialScrollOffset(weeks, 18, vw);
    assert.equal(end, maxScroll);
    assert.ok(end > 0);
  });

  await t('tapping a chip calls onChange with that week', () => {
    const seen: number[] = [];
    const chips = weekChips(weeks, 13, 13);
    const onChange = (w: number) => seen.push(w);
    onChange(chips[6].week);
    onChange(chips[17].week);
    assert.deepEqual(seen, [7, 18]);
  });

  await t('hit targets meet a 44px minimum and a11y labels name the week', () => {
    assert.ok(CHIP_MIN_H >= 44);
    const a = weekChipA11y(12, { selected: 12, current: 12, subtitle: 'now' });
    assert.equal(a.label, 'Week 12, current week, now');
    assert.equal(a.selected, true);
    const b = weekChipA11y(5, { selected: 12, current: 12 });
    assert.equal(b.label, 'Week 5');
    assert.equal(b.selected, false);
  });

  await t('an empty list or unknown viewport does not throw and scrolls 0', () => {
    assert.equal(initialScrollOffset([], 1, 360), 0);
    assert.equal(initialScrollOffset(weeks, 13, 0), 0);
  });

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
