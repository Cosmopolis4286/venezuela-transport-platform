import type { ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  FadeInDown,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

/**
 * VenRuta's motion: cards slide in one after another and buttons shrink a little when pressed.
 * Both follow the system "reduce motion" setting.
 */
export function CardReveal({ index = 0, children }: { index?: number; children: ReactNode }) {
  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 8) * 70)
        .duration(350)
        .springify()
        .damping(16)
        .reduceMotion(ReduceMotion.System)}
    >
      {children}
    </Animated.View>
  );
}

const SPRING = { damping: 15, stiffness: 300, reduceMotion: ReduceMotion.System };

/** A pressable that scales to 97 % while the finger is down. */
export function PressableScale({
  children,
  style,
  ...props
}: Omit<React.ComponentProps<typeof Pressable>, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      {...props}
      onPressIn={(event) => {
        // Reanimated shared values are written through `.value` by design.
        // eslint-disable-next-line react-hooks/immutability
        scale.value = withSpring(0.97, SPRING);
        props.onPressIn?.(event);
      }}
      onPressOut={(event) => {
        // eslint-disable-next-line react-hooks/immutability
        scale.value = withSpring(1, SPRING);
        props.onPressOut?.(event);
      }}
    >
      <Animated.View style={[animated, style]}>{children}</Animated.View>
    </Pressable>
  );
}
