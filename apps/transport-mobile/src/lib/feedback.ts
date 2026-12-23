import * as Haptics from 'expo-haptics';

/**
 * A short vibration that tells the driver how it went without looking at the screen (scanning a
 * line of passengers, taking a ride). Never throws: a phone without a vibrator just stays quiet.
 */
export function feedback(kind: 'success' | 'warning' | 'error'): void {
  const type = {
    success: Haptics.NotificationFeedbackType.Success,
    warning: Haptics.NotificationFeedbackType.Warning,
    error: Haptics.NotificationFeedbackType.Error,
  }[kind];
  void Haptics.notificationAsync(type).catch(() => undefined);
}
