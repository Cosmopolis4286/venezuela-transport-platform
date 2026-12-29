import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from './components';
import { radius, spacing, useColors } from './theme';
import { Text } from './text';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastApi {
  /** Short passing message (confirmations, soft errors); an error stays a little longer. */
  show: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const SHOW_MS = { success: 2800, info: 3200, error: 5000 } as const;

/** Shows one toast at a time above the bottom edge; a newer one replaces the current one. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const counter = useRef(0);
  const show = useCallback((message: string, tone: ToastTone = 'info') => {
    counter.current += 1;
    setToast({ id: counter.current, message, tone });
  }, []);
  const api = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} onDone={() => setToast(null)} /> : null}
    </ToastContext.Provider>
  );
}

function ToastView({ toast, onDone }: { toast: ToastItem; onDone: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(onDone);
    }, SHOW_MS[toast.tone]);
    return () => clearTimeout(timer);
  }, [opacity, onDone, toast.tone]);
  const palette = {
    success: [colors.successSurface, colors.success],
    error: [colors.dangerSurface, colors.danger],
    info: [colors.card, colors.text],
  }[toast.tone];
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: insets.bottom + spacing.lg, opacity }]}
    >
      <Pressable
        onPress={onDone}
        accessibilityRole={toast.tone === 'error' ? 'alert' : 'text'}
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: palette[0], borderColor: palette[1] }]}
      >
        <Text style={[styles.text, { color: palette[1] }]}>{toast.message}</Text>
      </Pressable>
    </Animated.View>
  );
}

export function useToast(): ToastApi {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside <ToastProvider>');
  return value;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.lg, right: spacing.lg, alignItems: 'center' },
  toast: {
    borderWidth: 1,
    borderRadius: radius,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    maxWidth: 520,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  text: { fontSize: 15, fontWeight: '600' },
});

/**
 * Shows the result of an action: a success (or info) goes out as a toast and takes no room in
 * the screen; an error or warning stays as a banner, next to what the person has to fix.
 */
export function Notice({
  message,
}: {
  message: { tone: 'error' | 'success' | 'warning' | 'info'; text: string } | null;
}) {
  const toast = useToast();
  useEffect(() => {
    if (message && (message.tone === 'success' || message.tone === 'info')) {
      toast.show(message.text, message.tone);
    }
  }, [message, toast]);
  if (!message || message.tone === 'success' || message.tone === 'info') return null;
  return <Banner tone={message.tone}>{message.text}</Banner>;
}
