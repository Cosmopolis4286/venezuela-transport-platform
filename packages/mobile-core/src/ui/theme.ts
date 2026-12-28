import { useColorScheme } from 'react-native';

/** VenRuta palette (navy / teal on a cool light background), shared with the web. */
const light = {
  background: '#f5f7fa',
  card: '#ffffff',
  text: '#101828',
  muted: '#667085',
  surface: '#eef1f6',
  border: '#eaecf0',
  /** Teal of the main action: white text on it passes WCAG AA. */
  primary: '#0f766e',
  primaryText: '#ffffff',
  /** Navy, for hero blocks and the selected chip. */
  brand: '#0f1b33',
  brandText: '#ffffff',
  /** Lighter navy: the end of the hero gradient. */
  brandLight: '#1c3b6b',
  /** Pale teal: tonal buttons, selected rows, icon tiles and ripples. */
  primarySoft: '#e6f6f3',
  /** Chevrons and secondary icons. */
  faint: '#98a2b3',
  danger: '#d92d20',
  dangerSurface: '#fef3f2',
  success: '#087443',
  successSurface: '#e7f8ef',
  warning: '#b54708',
  warningSurface: '#fff4e5',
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
/** Corner of fields and buttons; cards use `cardRadius`. */
export const radius = 16;
export const cardRadius = 20;

/** Soft navy shadows of VenRuta's cards (flat in dark mode, where they would not show). */
export function useShadow(level: 'card' | 'raised' = 'card') {
  const dark = useColorScheme() === 'dark';
  if (dark) return {};
  return level === 'card'
    ? {
        shadowColor: '#101828',
        shadowOpacity: 0.07,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      }
    : {
        shadowColor: '#101828',
        shadowOpacity: 0.14,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: 5,
      };
}

/**
 * Header of every stack: the page's own background, bold title, no line under it. The navy goes to
 * the hero blocks instead of a bar on every screen.
 */
export function useHeaderOptions() {
  const colors = useColors();
  return {
    headerStyle: { backgroundColor: colors.background },
    headerShadowVisible: false,
    headerTintColor: colors.text,
    headerTitleStyle: { fontWeight: '700' as const, fontSize: 18 },
    contentStyle: { backgroundColor: colors.background },
  };
}
