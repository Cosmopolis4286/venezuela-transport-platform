import * as Haptics from 'expo-haptics';

/**
 * A short vibration that confirms an important step without looking at the screen (a seat held, a
 * payment sent). Never throws: a phone without a vibrator just stays quiet.
 */
export function feedback(kind: 'success' | 'error'): void {
  const type =
    kind === 'success'
      ? Haptics.NotificationFeedbackType.Success
      : Haptics.NotificationFeedbackType.Error;
  void Haptics.notificationAsync(type).catch(() => undefined);
}
