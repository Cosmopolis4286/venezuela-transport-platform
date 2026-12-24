/** A screen refreshes itself only while the app is open in front of the person and the screen shows. */
export function shouldPoll(input: {
  enabled: boolean;
  appActive: boolean;
  focused: boolean;
}): boolean {
  return input.enabled && input.appActive && input.focused;
}
