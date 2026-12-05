export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Archive presets shown in Settings, in minutes. 0 means never. */
export const ARCHIVE_PRESETS = [
  { minutes: 60, label: '1 hour' },
  { minutes: 6 * 60, label: '6 hours' },
  { minutes: 12 * 60, label: '12 hours' },
  { minutes: 24 * 60, label: '24 hours' },
  { minutes: 3 * 24 * 60, label: '3 days' },
  { minutes: 7 * 24 * 60, label: '7 days' },
  { minutes: 30 * 24 * 60, label: '30 days' },
  { minutes: 0, label: 'Never' },
];

export function describeMinutes(minutes) {
  if (!minutes) return 'never';
  const preset = ARCHIVE_PRESETS.find((p) => p.minutes === minutes);
  if (preset) return preset.label;
  if (minutes % (24 * 60) === 0) return plural(minutes / (24 * 60), 'day');
  if (minutes % 60 === 0) return plural(minutes / 60, 'hour');
  return plural(minutes, 'minute');
}

function plural(n, unit) {
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

/** "just now", "5m", "3h", "2d", or a short date. */
export function shortAgo(ts, now = Date.now()) {
  const diff = Math.max(0, now - ts);
  if (diff < MINUTE) return 'just now';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Time left before a tab is archived, e.g. "archives in 3h". */
export function timeLeft(ms) {
  if (ms <= 0) return 'archiving soon';
  if (ms < HOUR) return `archives in ${Math.max(1, Math.ceil(ms / MINUTE))}m`;
  if (ms < DAY) return `archives in ${Math.round(ms / HOUR)}h`;
  return `archives in ${Math.round(ms / DAY)}d`;
}

/** Bucket label for the archive list. */
export function dayBucket(ts, now = Date.now()) {
  const d = new Date(ts);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const start = new Date(d);
  start.setHours(0, 0, 0, 0);
  const days = Math.round((today - start) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: today.getFullYear() === d.getFullYear() ? undefined : 'numeric' });
}
