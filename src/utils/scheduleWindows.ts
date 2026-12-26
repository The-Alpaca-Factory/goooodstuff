const WINDOW_DAYS = 28;

export function addDays(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// The first date not shown after `windows` 4-week windows. `dates` are sorted upcoming Bangkok dates.
export function scheduleEndDate(
  dates: string[],
  today: string,
  windows: number,
): string {
  let end = addDays(today, WINDOW_DAYS);
  // An empty first window moves to the first upcoming Session
  if (dates[0] && dates[0] >= end) end = addDays(dates[0], WINDOW_DAYS);
  for (let shown = 1; shown < windows; shown += 1) {
    const next = dates.find((date) => date >= end);
    if (!next) break;
    const adjacent = addDays(end, WINDOW_DAYS);
    // An empty next window moves on, so each step always adds a Session
    end = next < adjacent ? adjacent : addDays(next, WINDOW_DAYS);
  }
  return end;
}
