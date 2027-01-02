import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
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
import { cardRadius, radius, spacing, useColors, useShadow } from './theme';
import { FONT_SCALE_MAX, Text } from './text';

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

/** Big title with a muted line under it: the top of an inner screen (the header already has the back arrow). */
export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  const colors = useColors();
  return (
    <View style={{ gap: 2 }}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
        {title}
      </Text>
      {subtitle ? <Text style={[styles.body, { color: colors.muted }]}>{subtitle}</Text> : null}
    </View>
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
  small = false,
}: {
  children: ReactNode;
  muted?: boolean;
  selectable?: boolean;
  /** Caption size (13 pt) for notes that must not compete with the main action. */
  small?: boolean;
}) {
  const colors = useColors();
  return (
    <Text
      selectable={selectable}
      style={[
        styles.body,
        small ? styles.small : null,
        { color: muted ? colors.muted : colors.text },
      ]}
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
      maxFontSizeMultiplier={FONT_SCALE_MAX}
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
  icon,
  size = 'default',
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  /** primary: the one main action; secondary: tonal; outline: neutral; danger; link: text only. */
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'link';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  /** `large` (64 pt) for what a driver taps on the move. */
  size?: 'default' | 'large';
  /** What a screen reader says when the visible title alone is not enough ("Done: Oil change"). */
  accessibilityLabel?: string;
}) {
  const colors = useColors();
  const inactive = disabled || loading;
  const background = {
    primary: colors.primary,
    secondary: colors.primarySoft,
    outline: colors.card,
    danger: colors.danger,
    link: 'transparent',
  }[variant];
  const foreground = {
    primary: colors.primaryText,
    secondary: colors.primary,
    outline: colors.text,
    danger: '#ffffff',
    link: colors.primary,
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        variant === 'link' ? styles.link : styles.button,
        size === 'large' && variant !== 'link' && styles.buttonLarge,
        {
          backgroundColor: background,
          borderColor: variant === 'outline' ? colors.border : background,
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed && variant !== 'link' ? 0.98 : 1 }],
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <View style={styles.buttonContent}>
          {icon ? (
            <Ionicons name={icon} size={20} color={foreground} accessibilityElementsHidden />
          ) : null}
          <Text
            style={[
              styles.buttonText,
              { color: foreground },
              size === 'large' && variant !== 'link' && { fontSize: 18 },
              variant === 'link' && { fontSize: 15 },
            ]}
          >
            {title}
          </Text>
        </View>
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
  const shadow = useShadow();
  return (
    <View
      style={[styles.card, shadow, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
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
  badge = 0,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  tone?: 'primary' | 'brand';
  /** A count shown on the icon (unread notices): nothing when 0. */
  badge?: number;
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
          { backgroundColor: tone === 'brand' ? colors.brand : colors.primarySoft },
        ]}
      >
        {badge > 0 ? (
          <View
            style={{
              position: 'absolute',
              top: -6,
              right: -6,
              minWidth: 22,
              height: 22,
              borderRadius: 11,
              paddingHorizontal: 5,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.danger,
              borderWidth: 2,
              borderColor: colors.card,
              zIndex: 1,
            }}
          >
            <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '800' }}>
              {badge > 99 ? '99+' : badge}
            </Text>
          </View>
        ) : null}
        <Ionicons
          name={icon}
          size={24}
          color={tone === 'brand' ? '#ffffff' : colors.primary}
          accessibilityElementsHidden
        />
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
      <Text rigid style={[styles.badgeText, { color: foreground }]}>
        {label}
      </Text>
    </View>
  );
}

/** Mutually exclusive options shown as a row of chips. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  variant = 'chips',
}: {
  label?: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /**
   * `chips` (default): pills that wrap to several rows. `tabs`: one row of equal parts inside a
   * grey track, the chosen one lifted in white (the mode selector of the passenger home).
   */
  variant?: 'chips' | 'tabs';
}) {
  const colors = useColors();
  const shadow = useShadow();
  if (variant === 'tabs') {
    return (
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={[styles.tabsTrack, { backgroundColor: colors.surface }]}
      >
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              style={[styles.tab, selected ? [shadow, { backgroundColor: colors.card }] : null]}
            >
              <Text
                rigid
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={{
                  color: selected ? colors.text : colors.muted,
                  fontSize: 14,
                  fontWeight: selected ? '700' : '600',
                }}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }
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
                  borderColor: selected ? colors.brand : colors.border,
                  backgroundColor: selected ? colors.brand : colors.card,
                },
              ]}
            >
              <Text
                style={[
                  styles.small,
                  { color: selected ? colors.brandText : colors.text, fontWeight: '600' },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Small caps label above a group of list rows. */
export function SectionLabel({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <Text
      accessibilityRole="header"
      style={{
        color: colors.muted,
        fontSize: 13,
        fontWeight: '700',
        letterSpacing: 0.6,
        textTransform: 'uppercase',
        marginTop: spacing.sm,
        marginHorizontal: spacing.xs,
      }}
    >
      {children}
    </Text>
  );
}

/** Rows in one rounded white block, divided by hairlines (settings, shortcuts, «More»). */
export function ListGroup({ children }: { children: ReactNode }) {
  const colors = useColors();
  const shadow = useShadow();
  const rows = Array.isArray(children) ? children.filter(Boolean) : [children];
  return (
    <View style={[styles.listGroup, shadow, { backgroundColor: colors.card }]}>
      {rows.map((row, index) => (
        <View
          key={index}
          style={
            index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border }
          }
        >
          {row}
        </View>
      ))}
    </View>
  );
}

/**
 * One row of a `ListGroup`: icon tile, title, optional line of help and, at the end, a value, a
 * chevron or a control (`right`, e.g. a Switch). With `onPress` the whole row is the button
 * (48 pt tall at least).
 */
export function ListItem({
  icon,
  title,
  subtitle,
  value,
  right,
  onPress,
  tone = 'primary',
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  value?: string;
  right?: ReactNode;
  onPress?: () => void;
  tone?: 'primary' | 'warning' | 'danger';
}) {
  const colors = useColors();
  const tile = {
    primary: [colors.primarySoft, colors.primary],
    warning: [colors.warningSurface, colors.warning],
    danger: [colors.dangerSurface, colors.danger],
  }[tone];
  const content = (
    <>
      {icon ? (
        <View style={[styles.listIcon, { backgroundColor: tile[0] }]}>
          <Ionicons name={icon} size={20} color={tile[1]} accessibilityElementsHidden />
        </View>
      ) : null}
      <View style={styles.optionText}>
        <Text
          style={[styles.listTitle, { color: tone === 'danger' ? colors.danger : colors.text }]}
        >
          {title}
        </Text>
        {subtitle ? <Text style={{ color: colors.muted, fontSize: 13 }}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={{ color: colors.muted, fontSize: 14 }}>{value}</Text> : null}
      {right ?? null}
      {onPress && !right ? (
        <Ionicons
          name="chevron-forward"
          size={18}
          color={colors.faint}
          accessibilityElementsHidden
        />
      ) : null}
    </>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      android_ripple={{ color: colors.primarySoft }}
      onPress={onPress}
      style={styles.listItem}
    >
      {content}
    </Pressable>
  ) : (
    <View style={styles.listItem}>{content}</View>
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
  hero: { borderRadius: 24, padding: 20, gap: 6 },
  heroTitle: { fontSize: 24, fontWeight: '700' },
  heroSubtitle: { fontSize: 15, color: '#99f6e4', lineHeight: 21 },
  screen: { padding: spacing.lg, paddingBottom: spacing.xl * 2, gap: spacing.lg, flexGrow: 1 },
  listGap: { gap: spacing.lg },
  heading: { fontSize: 28, fontWeight: '800', letterSpacing: -0.4 },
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
    minHeight: 52,
    fontSize: 16,
  },
  button: {
    minHeight: 52,
    borderRadius: radius,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  buttonLarge: { minHeight: 64, borderRadius: 18 },
  buttonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 0 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  banner: { borderWidth: 1, borderRadius: 14, padding: spacing.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: cardRadius,
    padding: spacing.md,
  },
  optionIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: { flex: 1, gap: 2 },
  optionTitle: { fontSize: 16, fontWeight: '600' },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: cardRadius,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 13, fontWeight: '700' },
  segmented: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tabsTrack: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  tab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segment: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  listGroup: { borderRadius: cardRadius, overflow: 'hidden' },
  listItem: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  listIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listTitle: { fontSize: 16, fontWeight: '500' },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.lg,
  },
});
