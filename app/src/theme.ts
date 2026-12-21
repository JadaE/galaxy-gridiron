export const C = {
  bg: '#0B1022',
  bg2: '#0F1426',
  card: '#161C33',
  card2: '#1C2340',
  border: '#272F52',
  text: '#EEF1FF',
  sub: '#9AA3C7',
  /** WCAG AA (>=4.5:1 on bg, card, and card2) muted galaxy slate */
  dim: '#838DB8',
  mint: '#00CEB8',
  mintSoft: 'rgba(0,206,184,0.15)',
  purple: '#7B5CFF',
  magenta: '#C64CFF',
  pink: '#FF5FA2',
  gold: '#FFC857',
  red: '#FF5C7A',
  green: '#3DDC97',
  orange: '#FF9F43',
  /** v0.0.10: Picks "your pick" color, so it doesn't look like the green ✓ WIN */
  banana: '#FFE135',
};

/** Shared type scale (px). Use across shared UI and screens instead of ad-hoc font sizes. */
export const T = {
  xs: 11,
  sm: 12,
  md: 14,
  lg: 16,
  xl: 20,
  xxl: 26,
} as const;

export const POS_COLOR: Record<string, string> = {
  QB: '#FF5F8F', RB: '#2FE0B5', WR: '#56B4FF', TE: '#FFA94D', K: '#C7A8FF', DEF: '#B4BDD9', FLEX: '#8E8CFF',
};
export const posColor = (p?: string) => POS_COLOR[p || ''] || C.sub;

/** v0.0.12: smaller screen titles that also step down on narrow phones (Android also shrinks-to-fit; web ellipsizes). */
export const titleSize = (w: number) => (w < 360 ? 18 : w < 400 ? 20 : 22);
