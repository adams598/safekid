import { Platform, TextStyle, useColorScheme, useWindowDimensions } from 'react-native';
import { Tone } from '../lib/status';

const light = {
  dark: false, bg: '#F5F6F8', surface: '#FFFFFF', fill: '#ECEEF2', line: '#DDE1E7', text: '#1B1F27', text2: '#4F5866', control: '#7C8592',
  accent: '#2F5FB3', ok: '#1F6B47', warn: '#7D4E00', danger: '#B3362F', onFill: '#FFFFFF',
  accentSoft: '#E6EEFA', okSoft: '#E4F3EA', warnSoft: '#FCF0D9', dangerSoft: '#FBE9E7', unknownSoft: '#E9ECF1',
};
const dark: typeof light = {
  dark: true, bg: '#101319', surface: '#1B1F27', fill: '#282D37', line: '#333945', text: '#F2F4F7', text2: '#B4BCC8', control: '#7F8998',
  accent: '#8FB4F5', ok: '#7FD0A3', warn: '#F0BE6A', danger: '#FF9B92', onFill: '#101319',
  accentSoft: '#1F2E48', okSoft: '#17332A', warnSoft: '#3A2C12', dangerSoft: '#43201E', unknownSoft: '#2A303B',
};
export type Colors = typeof light;
export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);
export const toneColors = (c: Colors, tone: Tone) =>
  ({
    ok: { fg: c.ok, bg: c.okSoft }, warn: { fg: c.warn, bg: c.warnSoft }, danger: { fg: c.danger, bg: c.dangerSoft },
    accent: { fg: c.accent, bg: c.accentSoft }, unknown: { fg: c.text2, bg: c.unknownSoft },
  })[tone];

/** Apple's text sizes; the system font gives San Francisco on Apple devices without bundling it. */
export const type = {
  large: { fontSize: 32, lineHeight: 39, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  headline: { fontSize: 17, lineHeight: 23, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  small: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
} satisfies Record<string, TextStyle>;
export const webFont = Platform.OS === 'web' ? { fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' } : null;

export type Layout = 'phone' | 'tablet' | 'desktop';
export function useLayout(): Layout {
  const { width } = useWindowDimensions();
  return width < 700 ? 'phone' : width < 1100 ? 'tablet' : 'desktop';
}
