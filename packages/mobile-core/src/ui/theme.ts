import { useColorScheme } from 'react-native';

/** VenRuta palette (navy / teal on a cool light background), shared with the web. */
const light = {
  background: '#f8fafc',
  card: '#ffffff',
  text: '#14213d',
  muted: '#64748b',
  surface: '#f1f5f9',
  border: '#e2e8f0',
  primary: '#0f766e',
  primaryText: '#ffffff',
  /** Navy, for headers and hero blocks. */
  brand: '#14213d',
  brandText: '#ffffff',
  /** Lighter navy: the end of the header gradient and the second option tile. */
  brandLight: '#1f2e4d',
  /** Pale teal: ripple and highlights on option cards. */
  primarySoft: '#e6f4f2',
  /** Chevrons and secondary icons. */
  faint: '#8a97ab',
  danger: '#dc2626',
  dangerSurface: '#fef2f2',
  success: '#15803d',
  successSurface: '#f0fdf4',
  warning: '#b45309',
  warningSurface: '#fffbeb',
};

export type Palette = typeof light;

const dark: Palette = {
  background: '#0b1220',
  card: '#14213d',
  text: '#f8fafc',
  muted: '#94a3b8',
  surface: '#1f2e4d',
  border: '#2a3a5c',
  primary: '#14b8a6',
  primaryText: '#04201d',
  brand: '#14213d',
  brandText: '#ffffff',
  brandLight: '#1f2e4d',
  primarySoft: '#16363a',
  faint: '#8a97ab',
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

/** Soft navy shadows of VenRuta's cards (flat in dark mode, where they would not show). */
export function useShadow(level: 'card' | 'raised' = 'card') {
  const dark = useColorScheme() === 'dark';
  if (dark) return {};
  return level === 'card'
    ? {
        shadowColor: '#14213d',
        shadowOpacity: 0.08,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 3,
      }
    : {
        shadowColor: '#14213d',
        shadowOpacity: 0.14,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 5 },
        elevation: 5,
      };
}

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
