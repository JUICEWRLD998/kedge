import { token, users, api, GW, SPYX } from './lib.mjs';
const tok = await token(); const u = users();
const to = u['collateral-spike'].wallets.find(w => w.chain_family === 'solana').address;
for (const q of ['0.00189732', '0.001', '0.0005']) {
  const c = await api(tok, 'POST', `${GW}/transfers`, { asset_id: SPYX, qty: q, qty_unit: 'base', to }, u.spike.user_id);
  console.log(q, c.status, c.body.code || c.body.status, c.body.message || '', c.body.id || '');
}
