const relativeTime = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

export function relativeDate(value: string) {
  const elapsed = Date.parse(value) - Date.now();
  const days = Math.round(elapsed / 86_400_000);
  if (days) return relativeTime.format(days, 'day');
  const hours = Math.round(elapsed / 3_600_000);
  if (hours) return relativeTime.format(hours, 'hour');
  const minutes = Math.round(elapsed / 60_000);
  return minutes ? relativeTime.format(minutes, 'minute') : 'Ahora';
}
