import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';
import { Button } from './components';
import { spacing, useColors } from './theme';
import { Text } from './text';

/**
 * An empty list that says what it is and what to do next: an icon, a title, a line of help and,
 * when there is something to do, one button. Better than a grey line of text.
 */
export function EmptyState({
  icon,
  title,
  hint,
  actionTitle,
  onAction,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  hint?: string;
  actionTitle?: string;
  onAction?: () => void;
}) {
  const colors = useColors();
  return (
    <View style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl }}>
      <View
        style={{
          width: 72,
          height: 72,
          borderRadius: 36,
          backgroundColor: colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={32} color={colors.primary} accessibilityElementsHidden />
      </View>
      <Text
        accessibilityRole="header"
        style={{ color: colors.text, fontSize: 17, fontWeight: '600', textAlign: 'center' }}
      >
        {title}
      </Text>
      {hint ? (
        <Text style={{ color: colors.muted, fontSize: 15, textAlign: 'center' }}>{hint}</Text>
      ) : null}
      {actionTitle && onAction ? <Button title={actionTitle} onPress={onAction} /> : null}
    </View>
  );
}
