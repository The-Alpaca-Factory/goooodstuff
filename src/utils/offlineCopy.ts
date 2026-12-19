const BANGKOK = 'Asia/Bangkok';

function bangkokDay(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: BANGKOK }).format(ms);
}

// "Saved copy, updated 14:32", or with the day when it is not today
export function formatSavedCopyLabel(
  savedAt: number,
  now: number = Date.now(),
): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: BANGKOK,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(savedAt);
  if (bangkokDay(savedAt) === bangkokDay(now)) {
    return `Saved copy, updated ${time}`;
  }
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: BANGKOK,
    day: 'numeric',
    month: 'short',
  }).format(savedAt);
  return `Saved copy, updated ${day}, ${time}`;
}

// The text a browser gives a fetch that never got an answer (Chrome, Safari, Firefox)
export function isNetworkFailureMessage(message: string): boolean {
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(
    message,
  );
}
