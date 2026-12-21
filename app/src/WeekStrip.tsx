import React, { useEffect, useRef, useState } from 'react';
import { Text, ScrollView, ScrollViewInstance, LayoutChangeEvent } from 'react-native';
import { Tap } from './ui';
import { C } from './theme';
import {
  CHIP_GAP, CHIP_MIN_H, CHIP_W, initialScrollOffset, weekChips,
} from './weekStrip';

export { ALIGN, CHIP_GAP, CHIP_MIN_H, CHIP_W, initialScrollOffset, weekChips, weekChipA11y, weekIndex } from './weekStrip';

export type WeekStripProps = {
  weeks: number[];
  selected: number;
  /** Live / league week the strip opens on (center-left). Not necessarily the selected week. */
  current: number;
  onChange: (week: number) => void;
  subtitleFor?: (week: number) => string | undefined;
  testID?: string;
};

export default function WeekStrip({ weeks, selected, current, onChange, subtitleFor, testID = 'week-strip' }: WeekStripProps) {
  const ref = useRef<ScrollViewInstance>(null);
  const [viewportW, setViewportW] = useState(0);
  const weeksKey = weeks.join(',');
  const chips = weekChips(weeks, selected, current, subtitleFor);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== viewportW) setViewportW(w);
  };

  useEffect(() => {
    if (!viewportW || !weeks.length || !current) return;
    const x = initialScrollOffset(weeks, current, viewportW);
    const id = requestAnimationFrame(() => ref.current?.scrollTo({ x, y: 0, animated: false }));
    return () => cancelAnimationFrame(id);
  }, [weeksKey, current, viewportW, weeks]);

  return (
    <ScrollView
      ref={ref}
      horizontal
      testID={testID}
      onLayout={onLayout}
      showsHorizontalScrollIndicator={false}
      accessibilityLabel="Week picker"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexDirection: 'row', alignItems: 'stretch' }}
    >
      {chips.map(c => (
        <Tap
          key={c.week}
          testID={`${testID}-week-${c.week}`}
          onPress={() => onChange(c.week)}
          accessibilityRole="button"
          accessibilityLabel={c.a11y.label}
          accessibilityState={{ selected: c.a11y.selected }}
          style={{
            width: CHIP_W,
            minHeight: CHIP_MIN_H,
            marginRight: CHIP_GAP,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: c.selected ? C.mint : c.isCurrent ? C.purple : C.border,
            backgroundColor: c.selected ? C.mintSoft : C.card,
            paddingHorizontal: 6,
            paddingVertical: 6,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: c.selected ? C.mint : C.text, fontWeight: '800', fontSize: 12.5 }}>Wk {c.week}</Text>
          {c.subtitle ? <Text style={{ color: C.dim, fontSize: 10 }}>{c.subtitle}</Text> : null}
        </Tap>
      ))}
    </ScrollView>
  );
}
