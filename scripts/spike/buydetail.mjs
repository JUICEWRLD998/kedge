// Read-only: the detail of the P0 T2 buy order (tx hash, explorer link). Writes evidence/p0/t2-detail.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { token, users, api, GW } from './lib.mjs';
const id = JSON.parse(readFileSync(new URL('../../evidence/p0/t2-create.json', import.meta.url))).order_id;
const tok = await token();
const d = await api(tok, 'GET', `${GW}/orders/${id}`, null, users().spike.user_id);
const keep = { order_id: id, status: d.body.status, side: d.body.side, qty: d.body.qty, executed_vwap: d.body.executed_vwap, fee: d.body.fee, tx_hash: d.body.tx_hash, explorer_url: d.body.explorer_url };
writeFileSync(new URL('../../evidence/p0/t2-detail.json', import.meta.url), JSON.stringify(keep, null, 1));
console.log(d.status, JSON.stringify(keep));
