import { readFileSync, writeFileSync } from 'node:fs';
import { token, api, GW } from './lib.mjs';
const tok = await token(); const U = JSON.parse(readFileSync(new URL('../../.keys/spike-users.json', import.meta.url))).spike.user_id;
const SPYX = '0016331d-4c93-4dcd-87d5-12e0ff36f931';
const out = [];
const cases = [['buy','quote','0.10'],['buy','quote','0.50'],['buy','quote','1.00'],['buy','quote','1.20'],['buy','quote','1.40'],['sell','base','0.00005'],['sell','base','0.0002'],['sell','base','0.0007'],['sell','base','0.0019'],['sell','base','68']];
for (const [side, unit, qty] of cases) {
  const r = await api(tok, 'POST', `${GW}/quotes`, { asset_id: SPYX, qty, qty_unit: unit, side }, U);
  const line = { side, unit, qty, status: r.status, body: r.body };
  out.push(line);
  console.log(side, unit, qty, r.status, JSON.stringify(r.body).slice(0, 260));
}
writeFileSync(new URL('../../evidence/p0/quotes.json', import.meta.url), JSON.stringify(out, null, 1));
