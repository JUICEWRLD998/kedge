// P0c: how far back does /prices/history/point go for the SP500 perp and SPYX? Find real Fri-close -> Mon-open gaps.
import { writeFileSync } from 'node:fs';
const B = 'https://api.truemarkets.co/v1/defi/market/prices/history/point';
const pt = async (symbol, cls, ts) => { const r = await fetch(`${B}?symbol=${symbol}&timestamp=${ts}&asset_class=${cls}`); const t = await r.text(); try { return { status: r.status, ...JSON.parse(t) }; } catch { return { status: r.status, raw: t.slice(0, 120) }; } };
const now = Math.floor(Date.now() / 1000), day = 86400;
const out = { ran_at: new Date().toISOString(), depth: [], weekends: [] };
for (const d of [7, 30, 90, 180, 365, 540]) {
  const ts = now - d * day;
  const [p, s] = await Promise.all([pt('SP500', 'perp', ts), pt('SPYX', 'spot', ts)]);
  out.depth.push({ days_back: d, ts, perp: p, spyx: s });
  console.log(d + 'd', 'perp', p.status, p.price, 'age_h', p.timestamp ? ((ts - p.timestamp) / 3600).toFixed(1) : '-', '| spyx', s.status, s.price, 'age_h', s.timestamp ? ((ts - s.timestamp) / 3600).toFixed(1) : '-');
}
// Last 12 weekends: Friday 21:00 UTC (after the US close) vs Monday 13:30 UTC (before the open, perp trades through)
const d0 = new Date(); d0.setUTCHours(0, 0, 0, 0);
let fri = new Date(d0); while (fri.getUTCDay() !== 5) fri = new Date(fri - day * 1000);
if (fri.getTime() / 1000 + 21 * 3600 > now) fri = new Date(fri - 7 * day * 1000);
for (let i = 0; i < 12; i++) {
  const f = fri.getTime() / 1000 + 21 * 3600, m = f + 64.5 * 3600; // Mon 13:30 UTC
  const [a, b, sa, sb] = await Promise.all([pt('SP500', 'perp', f), pt('SP500', 'perp', m), pt('SPYX', 'spot', f), pt('SPYX', 'spot', m)]);
  const gap = a.price && b.price ? ((b.price / a.price - 1) * 1e4).toFixed(0) : null;
  const row = { friday: new Date(f * 1000).toISOString().slice(0, 10), perp_fri: a.price, perp_mon: b.price, gap_bp: gap, spyx_fri: sa.price, spyx_mon: sb.price, perp_ts_ok: a.timestamp && Math.abs(a.timestamp - f) < 3600 };
  out.weekends.push(row); console.log(JSON.stringify(row));
  fri = new Date(fri - 7 * day * 1000);
}
writeFileSync(new URL('../../evidence/p0-v2-c-history.json', import.meta.url), JSON.stringify(out, null, 1));
