import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/i18n-context';
import { defaultMaxLength, sanitizerFor, type FieldMask } from './input-rules';
import { CardReveal, PressableScale } from './motion';
import { radius, spacing, useColors, useShadow } from './theme';

/** Scrollable page that keeps inputs above the keyboard. */
export function Screen({
  children,
  safeTop = false,
  refreshControl,
}: {
  children: ReactNode;
  /** Pad for the status bar on screens without a navigation header. */
  safeTop?: boolean;
  refreshControl?: ComponentProps<typeof ScrollView>['refreshControl'];
}) {
  const colors = useColors();
  return (
    <SafeAreaView
      edges={safeTop ? ['top', 'bottom'] : ['bottom']}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.screen}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/**
 * Like `Screen`, but for long lists: rows are drawn as they scroll into view (FlatList). `header`
 * and `footer` scroll with the list and keep the same spacing as a `Screen`.
 */
export function ListScreen<T>({
  data,
  renderItem,
  keyExtractor,
  header,
  footer,
  refreshControl,
}: {
  data: readonly T[];
  renderItem: (item: T) => ReactNode;
  keyExtractor: (item: T) => string;
  header?: ReactNode;
  footer?: ReactNode;
  refreshControl?: ComponentProps<typeof FlatList>['refreshControl'];
}) {
  const colors = useColors();
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <FlatList
          data={data}
          renderItem={({ item, index }) => (
            <CardReveal index={index}>{renderItem(item)}</CardReveal>
          )}
          keyExtractor={keyExtractor}
          ListHeaderComponent={header ? <View style={styles.listGap}>{header}</View> : undefined}
          ListFooterComponent={footer ? <View style={styles.listGap}>{footer}</View> : undefined}
          contentContainerStyle={styles.screen}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
          initialNumToRender={6}
          windowSize={7}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
      {children}
    </Text>
  );
}

/** Navy block at the top of a home screen (VenRuta look): title and a short line under it. */
export function Hero({ title, subtitle }: { title: string; subtitle?: string }) {
  const colors = useColors();
  return (
    <LinearGradient
      colors={[colors.brand, colors.brandLight]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
    >
      <Text accessibilityRole="header" style={[styles.heroTitle, { color: colors.brandText }]}>
        {title}
      </Text>
      {subtitle ? <Text style={styles.heroSubtitle}>{subtitle}</Text> : null}
    </LinearGradient>
  );
}

export function Subheading({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <Text style={[styles.subheading, { color: colors.text }]}>{children}</Text>;
}

/** `selectable`: the text can be copied (account numbers, references). */
export function Body({
  children,
  muted = false,
  selectable = false,
}: {
  children: ReactNode;
  muted?: boolean;
  selectable?: boolean;
}) {
  const colors = useColors();
  return (
    <Text
      selectable={selectable}
      style={[styles.body, { color: muted ? colors.muted : colors.text }]}
    >
      {children}
    </Text>
  );
}

export function Field({
  label,
  hint,
  error,
  mask,
  ...input
}: TextInputProps & { label: string; hint?: string; error?: string; mask?: FieldMask }) {
  const colors = useColors();
  // Typing rules by keyboard (decimal, digits, phone) or mask (date), and a length cap.
  const sanitize = sanitizerFor(input, mask);
  const keyboardType = input.keyboardType ?? (mask ? 'number-pad' : undefined);
  // Password fields can be revealed on purpose (typing a long password blind is how typos happen).
  const [revealed, setRevealed] = useState(false);
  const t = useI18n().core.signIn;
  const secret = Boolean(input.secureTextEntry);
  const control = (
    <TextInput
      accessibilityLabel={label}
      placeholderTextColor={colors.muted}
      style={[
        styles.input,
        secret && { paddingRight: 84 },
        {
          color: colors.text,
          borderColor: error ? colors.danger : colors.border,
          backgroundColor: input.editable === false ? colors.surface : colors.card,
        },
      ]}
      maxLength={defaultMaxLength({ ...input, keyboardType }, mask)}
      {...input}
      secureTextEntry={secret && !revealed}
      autoCorrect={secret ? false : input.autoCorrect}
      keyboardType={keyboardType}
      onChangeText={
        sanitize && input.onChangeText
          ? (text) => input.onChangeText?.(sanitize(text))
          : input.onChangeText
      }
    />
  );
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      {secret ? (
        <View>
          {control}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? t.hidePassword : t.showPassword}
            accessibilityState={{ selected: revealed }}
            hitSlop={8}
            onPress={() => setRevealed((value) => !value)}
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              bottom: 0,
              justifyContent: 'center',
              paddingHorizontal: 12,
            }}
          >
            <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>
              {revealed ? t.hide : t.show}
            </Text>
          </Pressable>
        </View>
      ) : (
        control
      )}
      {error ? (
        <Text style={[styles.small, { color: colors.danger }]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.small, { color: colors.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'link';
  loading?: boolean;
  disabled?: boolean;
}) {
  const colors = useColors();
  const inactive = disabled || loading;
  const background =
    variant === 'primary' ? colors.primary : variant === 'danger' ? colors.danger : 'transparent';
  const foreground =
    variant === 'primary' ? colors.primaryText : variant === 'danger' ? '#ffffff' : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        variant === 'link' ? styles.link : styles.button,
        {
          backgroundColor: background,
          borderColor: variant === 'secondary' ? colors.border : background,
          opacity: inactive ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            { color: foreground },
            variant === 'link' && { textDecorationLine: 'underline' },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Banner({
  tone,
  children,
}: {
  tone: 'error' | 'success' | 'warning' | 'info';
  children: ReactNode;
}) {
  const colors = useColors();
  const palette = {
    error: [colors.dangerSurface, colors.danger],
    success: [colors.successSurface, colors.success],
    warning: [colors.warningSurface, colors.warning],
    info: [colors.surface, colors.text],
  }[tone];
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[styles.banner, { backgroundColor: palette[0], borderColor: palette[1] }]}
    >
      <Text style={[styles.body, { color: palette[1] }]}>{children}</Text>
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {children}
    </View>
  );
}

/** An Ionicons name, for the icon of an option card. */
export type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * VenRuta's option card: a coloured icon tile, a title and a line of help, with a soft shadow and a
 * chevron. The whole card is the button, so it works for people who do not read much.
 */
export function OptionCard({
  icon,
  title,
  subtitle,
  onPress,
  tone = 'primary',
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  tone?: 'primary' | 'brand';
}) {
  const colors = useColors();
  const shadow = useShadow();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      android_ripple={{ color: colors.primarySoft }}
      onPress={onPress}
      style={[styles.option, shadow, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      <View
        style={[
          styles.optionIcon,
          { backgroundColor: tone === 'brand' ? colors.brandLight : colors.primary },
        ]}
      >
        <Ionicons name={icon} size={24} color="#ffffff" accessibilityElementsHidden />
      </View>
      <View style={styles.optionText}>
        <Text style={[styles.optionTitle, { color: colors.text }]}>{title}</Text>
        {subtitle ? <Text style={{ color: colors.muted }}>{subtitle}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} accessibilityElementsHidden />
    </PressableScale>
  );
}

export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}) {
  const colors = useColors();
  const [background, foreground] = {
    neutral: [colors.surface, colors.text],
    success: [colors.successSurface, colors.success],
    warning: [colors.warningSurface, colors.warning],
    danger: [colors.dangerSurface, colors.danger],
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <Text style={[styles.badgeText, { color: foreground }]}>{label}</Text>
    </View>
  );
}

/** Mutually exclusive options shown as a row of chips. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      {label ? <Text style={[styles.label, { color: colors.text }]}>{label}</Text> : null}
      <View accessibilityRole="radiogroup" style={styles.segmented}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              style={[
                styles.segment,
                {
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: selected ? colors.primary : colors.card,
                },
              ]}
            >
              <Text style={[styles.small, { color: selected ? colors.primaryText : colors.text }]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

export function Centered({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <View style={[styles.centered, { backgroundColor: colors.background }]}>{children}</View>;
}

const styles = StyleSheet.create({
  hero: { borderRadius: 16, padding: 20, gap: 6 },
  heroTitle: { fontSize: 24, fontWeight: '700' },
  heroSubtitle: { fontSize: 15, color: '#99f6e4', lineHeight: 21 },
  screen: { padding: spacing.lg, gap: spacing.lg, flexGrow: 1 },
  listGap: { gap: spacing.lg },
  heading: { fontSize: 24, fontWeight: '700' },
  subheading: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13 },
  field: { gap: spacing.xs },
  label: { fontSize: 14, fontWeight: '500' },
  input: {
    borderWidth: 1,
    borderRadius: radius,
    paddingHorizontal: spacing.md,
    paddingVertical: Platform.OS === 'ios' ? spacing.md : spacing.sm,
    fontSize: 16,
  },
  button: {
    minHeight: 46,
    borderRadius: radius,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  link: { minHeight: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 0 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  banner: { borderWidth: 1, borderRadius: radius, padding: spacing.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
  },
  optionIcon: {
    width: 48,
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: { flex: 1, gap: 2 },
  optionTitle: { fontSize: 16, fontWeight: '600' },
  card: { borderWidth: 1, borderRadius: radius, padding: spacing.lg, gap: spacing.sm },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  badgeText: { fontSize: 12, fontWeight: '600' },
  segmented: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  segment: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.lg,
  },
});
