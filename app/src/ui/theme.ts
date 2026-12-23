import { Platform, TextStyle, useColorScheme, useWindowDimensions } from 'react-native';
import { Tone } from '../lib/status';

/** iOS semantic colours. Text-bearing tints are darkened where Apple's own fall under 4.5:1. */
const light = {
  dark: false, bg: '#F2F2F7', surface: '#FFFFFF', fill: '#E9E9EE', line: 'rgba(60,60,67,0.22)', text: '#000000', text2: '#62626A', control: '#AEAEB2',
  accent: '#0068D6', accentFill: '#0068D6', raised: '#FFFFFF', ok: '#1D7F3B', warn: '#A35200', danger: '#D70015', onFill: '#FFFFFF', switchOn: '#34C759', bar: 'rgba(249,249,251,0.82)',
};
const dark: typeof light = {
  dark: true, bg: '#000000', surface: '#1C1C1E', fill: '#2C2C2E', line: 'rgba(84,84,88,0.65)', text: '#FFFFFF', text2: '#A1A1A8', control: '#636366',
  accent: '#3D9BFF', accentFill: '#0A6CDB', raised: '#2C2C2E', ok: '#30D158', warn: '#FF9F0A', danger: '#FF6961', onFill: '#FFFFFF', switchOn: '#30D158', bar: 'rgba(28,28,30,0.82)',
};
export type Colors = typeof light;
export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);
export const toneColor = (c: Colors, tone: Tone) => ({ ok: c.ok, warn: c.warn, danger: c.danger, accent: c.text2, unknown: c.text2 })[tone];

const touch = {
  large: { fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: 0.2 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400' },
  small: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
} satisfies Record<string, TextStyle>;
/** A computer is read from farther but pointed at precisely: Apple uses smaller text there. */
const desktop: typeof touch = {
  large: { fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: 0 },
  title: { fontSize: 20, lineHeight: 25, fontWeight: '700' },
  headline: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
};
export type TextKind = keyof typeof touch;
export const webFont = Platform.OS === 'web' ? { fontFamily: '-apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, sans-serif' } : null;
/** Translucency belongs to navigation only, never to content. */
export const glass = Platform.OS === 'web' ? ({ backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)' } as object) : null;

/** phone: sheet and bottom tabs (iPhone). tablet: tabs on top (iPad portrait). desktop: sidebar (iPad landscape, Mac). */
export type Layout = 'phone' | 'tablet' | 'desktop';
export function useLayout(): Layout {
  const { width } = useWindowDimensions();
  return width < 700 ? 'phone' : width < 1000 ? 'tablet' : 'desktop';
}
export const useType = () => (useLayout() === 'desktop' && Platform.OS === 'web' ? desktop : touch);
