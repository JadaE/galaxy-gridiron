/** Layout and a11y helpers for the horizontal week strip. No React Native imports, so tests can run under tsx. */
export const CHIP_W = 64;
export const CHIP_GAP = 6;
export const CHIP_MIN_H = 44;
/** Place the current week's chip this far from the left of the viewport (center-left). */
export const ALIGN = 0.28;

export function weekIndex(weeks: number[], week: number): number {
  const i = weeks.indexOf(week);
  return i < 0 ? 0 : i;
}

/** Scroll X that puts `current` at center-left of the viewport, clamped to the content. */
export function initialScrollOffset(
  weeks: number[],
  current: number,
  viewportWidth: number,
  chipW = CHIP_W,
  gap = CHIP_GAP,
  align = ALIGN,
): number {
  if (viewportWidth <= 0 || weeks.length === 0) return 0;
  const i = weekIndex(weeks, current);
  const stride = chipW + gap;
  const x = i * stride;
  const content = weeks.length * stride;
  const maxScroll = Math.max(0, content - viewportWidth);
  return Math.min(maxScroll, Math.max(0, x - viewportWidth * align));
}

export function weekChipA11y(
  week: number,
  opts: { selected: number; current: number; subtitle?: string },
): { label: string; selected: boolean } {
  const parts = [`Week ${week}`];
  if (week === opts.current) parts.push('current week');
  if (opts.subtitle) parts.push(opts.subtitle);
  return { label: parts.join(', '), selected: week === opts.selected };
}

export type WeekChip = {
  week: number;
  title: string;
  subtitle: string;
  selected: boolean;
  isCurrent: boolean;
  a11y: { label: string; selected: boolean };
};

export function weekChips(
  weeks: number[],
  selected: number,
  current: number,
  subtitleFor?: (week: number) => string | undefined,
): WeekChip[] {
  return weeks.map(week => {
    const subtitle = subtitleFor?.(week) || '';
    return {
      week,
      title: `Wk ${week}`,
      subtitle,
      selected: week === selected,
      isCurrent: week === current,
      a11y: weekChipA11y(week, { selected, current, subtitle: subtitle || undefined }),
    };
  });
}
