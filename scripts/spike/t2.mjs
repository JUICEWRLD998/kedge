import { writeFileSync } from 'node:fs';
import { token, users, api, GW, SPYX, stamp, sleep } from './lib.mjs';
const tok = await token(); const U = users().spike;
const c = await api(tok, 'POST', `${GW}/orders`, { asset_id: SPYX, qty: '1.40', qty_unit: 'quote', side: 'buy', type: 'market', venue: 'defi' }, U.user_id);
console.log('create', c.status, JSON.stringify(c.body).slice(0, 700));
writeFileSync(new URL('../../evidence/p0/t2-create.json', import.meta.url), JSON.stringify(c.body, null, 1));
if (c.status >= 300 || !c.body.order_id) { console.log('STOP: no order'); process.exit(1); }
const q = c.body.quote || {};
if ((q.issues || []).length || !c.body.payloads?.length) { console.log('STOP: issues/no payloads'); process.exit(1); }
const signatures = c.body.payloads.map(p => stamp(U, p.payload));
const t0 = Date.now();
const e = await api(tok, 'POST', `${GW}/orders/${c.body.order_id}/execute`, { signatures, auth_type: 'api_key' }, U.user_id);
console.log('execute', e.status, JSON.stringify(e.body));
if (e.status >= 300) process.exit(1);
for (let i = 0; i < 60; i++) {
  await sleep(2000);
  const g = await api(tok, 'GET', `${GW}/orders/${c.body.order_id}/status`, null, U.user_id);
  console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', JSON.stringify(g.body));
  if (['complete', 'failed', 'canceled'].includes(g.body.status)) break;
}
