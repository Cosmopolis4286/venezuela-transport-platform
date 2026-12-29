import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { currentTab, type BarTab } from './bottom-bar-rules';
import { spacing, useColors } from './theme';
import { Text } from './text';

/** True while the keyboard is open: the bar steps aside so it never covers what is typed. */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setOpen(true),
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setOpen(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

/** Whether the bar shows on this screen: only on the main screen of a tab, and not while typing. */
export function useBarVisible(pathname: string, tabs: readonly BarTab[]): boolean {
  const typing = useKeyboardOpen();
  return !typing && currentTab(pathname, tabs) !== null;
}

/**
 * The bar at the foot of the screen, with the main places of the app one tap away. Big targets,
 * a label under each icon (nobody has to guess what an icon means) and a count on the one with
 * something waiting. It draws nothing off the main screens; the app decides how to move
 * (`onPress`), because the router belongs to the app.
 */
export function BottomBar({
  tabs,
  pathname,
  onPress,
  label,
}: {
  tabs: readonly BarTab[];
  pathname: string;
  onPress: (tab: BarTab) => void;
  /** Accessibility name of the bar itself. */
  label: string;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const visible = useBarVisible(pathname, tabs);
  const active = currentTab(pathname, tabs);
  if (!visible || tabs.length === 0) return null;
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        backgroundColor: colors.card,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        paddingTop: spacing.xs,
        paddingBottom: spacing.xs + insets.bottom,
        paddingHorizontal: spacing.xs,
      }}
    >
      {tabs.map((tab) => {
        const selected = active?.key === tab.key;
        const badge = tab.badge ?? 0;
        const color = selected ? colors.primary : colors.muted;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={badge > 0 ? `${tab.label}, ${badge}` : tab.label}
            android_ripple={{ color: colors.primarySoft, borderless: true }}
            onPress={() => onPress(tab)}
            style={{
              flex: 1,
              minHeight: 56,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              borderRadius: 16,
              marginHorizontal: 2,
              backgroundColor: selected ? colors.primarySoft : 'transparent',
            }}
          >
            <View>
              <Ionicons
                name={selected && tab.activeIcon ? tab.activeIcon : tab.icon}
                size={24}
                color={color}
                accessibilityElementsHidden
              />
              {badge > 0 ? (
                <View
                  style={{
                    position: 'absolute',
                    top: -4,
                    right: -10,
                    minWidth: 18,
                    height: 18,
                    borderRadius: 9,
                    paddingHorizontal: 4,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.warning,
                  }}
                >
                  <Text rigid style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>
                    {badge > 99 ? '99+' : badge}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              rigid
              numberOfLines={1}
              style={{ color, fontSize: 13, fontWeight: selected ? '700' : '500' }}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
