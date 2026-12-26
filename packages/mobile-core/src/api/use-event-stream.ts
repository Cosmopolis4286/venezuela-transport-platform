import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../auth/auth-context';
import { openEventStream, type StreamEvent } from './event-stream';

/**
 * Listens to a server-sent events stream of the API (e.g. a taxi ride) while `path` is set and the
 * app is in front and the screen shows; `onEvent` runs for each event. Returns whether the connection is open, so the
 * screen can poll slowly (only as a safety net) while it is and as usual while it is not. Opening
 * (and reopening) a stream always sends `ready`: the screen should ask for its data then.
 */
export function useEventStream(
  path: string | null,
  onEvent: (event: StreamEvent) => void,
): boolean {
  const { api } = useAuth();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const latest = useRef(onEvent);
  useEffect(() => {
    latest.current = onEvent;
  });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setActive(state === 'active'),
    );
    return () => subscription.remove();
  }, []);

  // Only with the app in front and this screen showing, like polling: a hidden screen hears nothing.
  const enabled = path !== null && active && focused;
  useEffect(() => {
    if (!enabled || path === null) return;
    const stop = openEventStream({
      url: api.url(path),
      headers: async (): Promise<Record<string, string>> => {
        const token = await api.accessToken();
        return token ? { Authorization: `Bearer ${token}` } : {};
      },
      onEvent: (event) => latest.current(event),
      onConnection: setOpen,
    });
    return () => {
      stop();
      setOpen(false);
    };
  }, [api, enabled, path]);

  return enabled && open;
}
