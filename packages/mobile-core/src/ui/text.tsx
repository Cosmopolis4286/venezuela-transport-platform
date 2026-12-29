import { Text as NativeText, type TextProps } from 'react-native';

/**
 * Largest size the text may grow to when the person raises the font size in the phone's settings
 * (1.6 = 160 %). Without a cap, the biggest system setting breaks tabs, seats and badges; with
 * it, text still grows a lot, which is what matters for older people.
 */
export const FONT_SCALE_MAX = 1.6;
/** Cap for text inside fixed-size parts (tabs, seats, badges, bottom bar): it grows less. */
export const FONT_SCALE_RIGID = 1.2;

/**
 * The app's `Text`: the same as React Native's, with a default cap on font scaling. Use it instead
 * of importing `Text` from `react-native` (a lint rule enforces it). `rigid` is for text in
 * fixed-size parts; an explicit `maxFontSizeMultiplier` still wins.
 */
export function Text({
  rigid = false,
  maxFontSizeMultiplier,
  ...props
}: TextProps & { rigid?: boolean }) {
  return (
    <NativeText
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? (rigid ? FONT_SCALE_RIGID : FONT_SCALE_MAX)}
      {...props}
    />
  );
}
