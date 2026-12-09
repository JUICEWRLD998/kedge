// Display helpers for the client. Inputs are the API's decimal strings. Display only: money math stays bigint on the server.
export const micro = (s: string | bigint | null | undefined) => (s == null ? 0 : Number(s) / 1e6);
export const nano = (s: string | bigint | null | undefined) => (s == null ? 0 : Number(s) / 1e9);
export const shares = (units: string | bigint) => Number(units) / 1e8;

const nf = (min: number, max = min) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: min, maximumFractionDigits: max });
const usd2f = nf(2);
export const usd = (x: number, dp = 2) => (dp === 2 ? usd2f : nf(dp)).format(x);
/** Floor to cents: a limit or balance shown must never exceed the real one. */
export const usdFloor = (x: number) => usd2f.format(Math.floor(x * 100 + 1e-9) / 100);
export const sharesText = (units: string | bigint) => `${shares(units).toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} SPYX`;
export const pct = (bps: number, dp = 0) => `${(bps / 100).toFixed(dp)}%`;
export const signedPct = (x: number, dp = 1) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(dp)}%`;

export function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
export const dateTime = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const dayLabel = (iso: string) => {
  const d = new Date(iso); const t = new Date();
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, t)) return 'Today';
  if (same(d, new Date(t.getTime() - 86_400_000))) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};

/** Debt right now from the last server read: simple interest per second on outstanding principal, rounded up like the server. */
export function liveDebtMicro(principalMicro: string, interestMicro: string, aprBps: number, readAtMs: number, nowMs: number, open: boolean) {
  const p = Number(principalMicro);
  const extra = open ? Math.ceil((p * aprBps * Math.max(0, (nowMs - readAtMs) / 1000)) / (10_000 * 31_536_000)) : 0;
  return { interest: Number(interestMicro) + extra, debt: p + Number(interestMicro) + extra };
}
