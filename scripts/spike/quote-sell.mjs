// P0b: real SPYX sell quotes with no funds. Records price, fee, quote id, and bp vs the SP500 perp-implied anchor.
import { readFileSync, writeFileSync } from 'node:fs';
import { token, api, GW } from './lib.mjs';
const SPYX = '0016331d-4c93-4dcd-87d5-12e0ff36f931';
const tok = await token();
const U = JSON.parse(readFileSync(new URL('../../.keys/spike-users.json', import.meta.url))).book.user_id;
const out = { ran_at: new Date().toISOString(), cases: [] };
for (const [unit, qty] of [['base', '1'], ['base', '10'], ['base', '68'], ['base', '500'], ['base', '2000']]) {
  const withHdr = await api(tok, 'POST', `${GW}/quotes`, { asset_id: SPYX, qty, qty_unit: unit, side: 'sell' }, U);
  const noHdr = await api(tok, 'POST', `${GW}/quotes`, { asset_id: SPYX, qty, qty_unit: unit, side: 'sell' });
  out.cases.push({ unit, qty, with_on_behalf_of: withHdr, org_only: noHdr });
  console.log(qty, 'on-behalf', withHdr.status, JSON.stringify(withHdr.body).slice(0, 300));
  console.log(qty, 'org-only ', noHdr.status, JSON.stringify(noHdr.body).slice(0, 300));
}
const pt = await fetch('https://api.truemarkets.co/v1/defi/market/prices/history/point?symbol=SPYX&timestamp=' + Math.floor(Date.now() / 1000) + '&asset_class=spot').then(r => r.json());
out.spyx_point = pt;
console.log('spyx point', JSON.stringify(pt));
writeFileSync(new URL('../../evidence/p0-v2-b-quote-sell.json', import.meta.url), JSON.stringify(out, null, 1));
