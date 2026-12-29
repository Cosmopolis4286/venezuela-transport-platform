import { PASSWORD_MIN_LENGTH, passwordStrength, passwordStrengthLevel } from '@vtp/shared-types';
import { View } from 'react-native';
import { useI18n } from '../i18n/i18n-context';
import { useColors } from './theme';
import { Text } from './text';

const BARS = ['#dc2626', '#d97706', '#65a30d', '#059669'];

/** Live hint under a new-password field: four bars and a sentence (a hint, never a rule). */
export function StrengthMeter({ password }: { password: string }) {
  const colors = useColors();
  const t = useI18n().core.register.strength;
  const strength = passwordStrength(password);
  if (strength === 'empty') return null;
  const level = passwordStrengthLevel(strength);
  const text = strength === 'tooShort' ? t.tooShort(PASSWORD_MIN_LENGTH) : t[strength];
  return (
    <View accessible accessibilityLiveRegion="polite" accessibilityLabel={text} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {[1, 2, 3, 4].map((bar) => (
          <View
            key={bar}
            style={{
              flex: 1,
              height: 6,
              borderRadius: 3,
              backgroundColor: bar <= level ? BARS[level - 1] : colors.border,
            }}
          />
        ))}
      </View>
      <Text style={{ fontSize: 13, color: colors.muted }}>{text}</Text>
    </View>
  );
}
