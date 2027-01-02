import { Ionicons } from '@expo/vector-icons';
import { PressableScale, Text, spacing, useColors } from '@vtp/mobile-core';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

/**
 * A title that opens and folds what is under it, to keep a long screen short. Folded content is
 * not drawn (and cards that load their own data do not load until it is opened).
 */
export function CollapsibleSection({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={{ gap: spacing.md }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: 48,
        }}
      >
        <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>{title}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={22} color={colors.muted} />
      </PressableScale>
      {open ? children : null}
    </View>
  );
}
