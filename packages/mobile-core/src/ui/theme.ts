import { useColorScheme } from 'react-native';

/** Brand palette (Orivana): navy blue, sky blue and orange on a cool light background, shared with the web. */
const light = {
  background: '#f8fafc',
  card: '#ffffff',
  text: '#0a1a4a',
  muted: '#64748b',
  surface: '#f1f5f9',
  border: '#e2e8f0',
  primary: '#0e308e',
  primaryText: '#ffffff',
  /** Navy, for headers and hero blocks. */
  brand: '#0a2260',
  /** Orange accent: marks and highlights, never text on white. */
  accent: '#f36e04',
  brandText: '#ffffff',
  danger: '#dc2626',
  dangerSurface: '#fef2f2',
  success: '#15803d',
  successSurface: '#f0fdf4',
  warning: '#b45309',
  warningSurface: '#fffbeb',
};

export type Palette = typeof light;

const dark: Palette = {
  background: '#050d26',
  card: '#0a2260',
  text: '#f8fafc',
  muted: '#94a3b8',
  surface: '#12307a',
  border: '#1f3f8f',
  primary: '#4da3e6',
  primaryText: '#04163f',
  brand: '#0a2260',
  accent: '#f36e04',
  brandText: '#ffffff',
  danger: '#f87171',
  dangerSurface: '#2a1212',
  success: '#4ade80',
  successSurface: '#0f2416',
  warning: '#fbbf24',
  warningSurface: '#2a1f0a',
};

export function useColors(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = 12;

/** Navy header of every stack (VenRuta look): same in light and dark. */
export function useHeaderOptions() {
  const colors = useColors();
  return {
    headerStyle: { backgroundColor: colors.brand },
    headerTintColor: colors.brandText,
    headerTitleStyle: { fontWeight: '700' as const },
    contentStyle: { backgroundColor: colors.background },
  };
}
