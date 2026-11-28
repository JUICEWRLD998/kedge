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
