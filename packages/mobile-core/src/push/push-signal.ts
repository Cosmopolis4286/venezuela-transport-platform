/**
 * A push notice that arrives while the app is open means something changed on the server (a taxi
 * accepted the ride, a payment cleared). Screens that poll listen here and ask right away instead
 * of waiting for their next tick, so the polling can be slow and the screen still feels instant.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

/** Called when a notice arrives with the app open. */
export function notifyPushArrived(): void {
  for (const listener of [...listeners]) listener();
}

/** Subscribes to arrivals; returns the function that stops it. */
export function onPushArrived(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
