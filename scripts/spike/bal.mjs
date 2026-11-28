import { readFileSync } from 'node:fs';
import { token, api, GW } from './lib.mjs';
const db = JSON.parse(readFileSync(new URL('../../.keys/spike-users.json', import.meta.url)));
const tok = await token();
const who = process.argv[2] || 'spike';
const r = await api(tok, 'GET', `${GW}/balances`, null, db[who].user_id);
console.log(who, r.status);
for (const b of (r.body.data || [])) if (Number(b.total) > 0) console.log(b.symbol, b.chain, 'total', b.total, 'avail', b.available, 'venue', b.venue);
if (!(r.body.data || []).some(b => Number(b.total) > 0)) console.log('no balance yet', JSON.stringify(r.body).slice(0, 300));
