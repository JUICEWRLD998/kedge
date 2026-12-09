// Saves the S&P 500 perp's hourly candles (Hyperliquid, coin xyz:SP500) to evidence/weekends-hl-1h.json.
// Completed weekends never change, so the app serves history from this file and only asks Hyperliquid for anything newer.
import { writeFileSync } from 'node:fs';
const now = Date.now();
const res = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ type: 'candleSnapshot', req: { coin: 'xyz:SP500', interval: '1h', startTime: Date.parse('2026-08-01T00:00:00Z'), endTime: now } }) });
if (!res.ok) throw new Error('HTTP ' + res.status);
const raw = await res.json();
const candles = raw.map(c => [c.t, Number(c.o), Number(c.c)]).filter(c => c[1] > 0 && c[2] > 0);
writeFileSync('evidence/weekends-hl-1h.json', JSON.stringify({ source: 'Hyperliquid candleSnapshot xyz:SP500 1h', savedAt: new Date(now).toISOString(), columns: ['t_ms', 'open', 'close'], candles }));
console.log('candles', candles.length, 'first', new Date(candles[0][0]).toISOString(), 'last', new Date(candles.at(-1)[0]).toISOString());
