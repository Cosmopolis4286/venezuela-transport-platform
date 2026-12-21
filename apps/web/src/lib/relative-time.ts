/** "en 25 min", "en 3 h", "mañana", "en 4 días": how far away a departure is (Spanish). */
export function departsIn(iso: string, now: number = Date.now()): string {
  const minutes = Math.round((Date.parse(iso) - now) / 60_000);
  if (minutes <= 0) return 'ya salió';
  if (minutes < 60) return `en ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `en ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'mañana' : `en ${days} días`;
}
