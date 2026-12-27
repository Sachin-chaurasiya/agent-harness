// Turns numbers, sizes and times into words.

export function plural(count, one, many = `${one}s`) {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

export function fileSize(bytes) {
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  if (bytes < 1e9) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

// For estimates. More detail than this would promise more than we know.
export function roughTime(seconds) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return 'Less than a minute';
  if (minutes < 60) return `About ${plural(minutes, 'minute')}`;

  const hours = Math.floor(minutes / 60);
  const minutesLeft = Math.round((minutes % 60) / 10) * 10;
  // 1 hour and 57 minutes rounds up to 1 hour and 60 minutes, which people call 2 hours.
  if (minutesLeft === 60) return `About ${plural(hours + 1, 'hour')}`;
  if (minutesLeft === 0) return `About ${plural(hours, 'hour')}`;
  return `About ${plural(hours, 'hour')} ${minutesLeft} minutes`;
}

export function duration(seconds) {
  return seconds < 90 ? plural(seconds, 'second') : plural(Math.round(seconds / 60), 'minute');
}

const SECONDS_IN = { day: 86400, hour: 3600, minute: 60 };

// Such as "yesterday" or "3 hours ago".
export function timeAgo(time) {
  const seconds = (time - Date.now()) / 1000;
  const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  for (const [unit, length] of Object.entries(SECONDS_IN)) {
    if (Math.abs(seconds) >= length) return format.format(Math.round(seconds / length), unit);
  }
  return 'just now';
}
