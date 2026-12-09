// NYSE hours in America/New_York. Holidays after 2026 are UNVERIFIED until copied from nyse.com.
const HOLIDAYS = new Set(['2026-12-25', '2027-01-01']);
const EARLY_CLOSE = new Set(['2026-11-27', '2026-12-24']);

function ny(t: Date) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
  });
  const p = Object.fromEntries(f.formatToParts(t).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute), wd: p.weekday };
}

export function marketState(t: Date): 'open' | 'closed' {
  const { date, mins, wd } = ny(t);
  if (wd === 'Sat' || wd === 'Sun' || HOLIDAYS.has(date)) return 'closed';
  const close = EARLY_CLOSE.has(date) ? 13 * 60 : 16 * 60;
  return mins >= 9 * 60 + 30 && mins < close ? 'open' : 'closed';
}

/** Unix seconds of the most recent NYSE close at or before `t`. Walks back day by day; handles DST, holidays and early closes. */
export function lastClose(t: Date): number {
  for (let back = 0; back < 10; back++) {
    const probe = new Date(t.getTime() - back * 86_400_000);
    const { date, wd } = ny(probe);
    if (wd === 'Sat' || wd === 'Sun' || HOLIDAYS.has(date)) continue;
    const [y, m, d] = date.split('-').map(Number);
    const closeMins = EARLY_CLOSE.has(date) ? 13 * 60 : 16 * 60;
    // New York is UTC-4 or UTC-5: take the offset whose local time reads exactly the close.
    for (const off of [4, 5]) {
      const utc = Date.UTC(y, m - 1, d, 0, closeMins + off * 60);
      const c = ny(new Date(utc));
      if (c.date === date && c.mins === closeMins) {
        if (utc <= t.getTime()) return utc / 1000;
        break; // today's close is still ahead: look at the previous trading day
      }
    }
  }
  throw new Error('no NYSE close found in the last 10 days');
}
