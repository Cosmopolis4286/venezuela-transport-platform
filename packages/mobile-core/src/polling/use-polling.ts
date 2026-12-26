import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { onPushArrived } from '../push/push-signal';
import { shouldPoll } from './polling';

/**
 * Calls `tick` every `intervalMs` while `enabled`, but only with the app in the foreground and
 * this screen in front: in the background, or under another screen, nothing is downloaded (the
 * passenger's data and battery). Coming back asks once right away, so the screen is not stale.
 * A push notice that arrives meanwhile also asks right away: the interval can then be slow.
 */
export function usePolling(tick: () => void | Promise<void>, intervalMs: number, enabled = true) {
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [focused, setFocused] = useState(true);
  const latest = useRef(tick);
  useEffect(() => {
    latest.current = tick;
  });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setAppActive(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const polling = shouldPoll({ enabled, appActive, focused });
  const paused = useRef(false);
  useEffect(() => {
    if (!polling) {
      paused.current = true;
      return;
    }
    if (paused.current) {
      paused.current = false;
      void latest.current();
    }
    const timer = setInterval(() => void latest.current(), intervalMs);
    return () => clearInterval(timer);
  }, [polling, intervalMs]);

  // A notice arriving with the app open means something changed: ask now, not at the next tick.
  useEffect(() => {
    if (!polling) return;
    return onPushArrived(() => void latest.current());
  }, [polling]);
}
