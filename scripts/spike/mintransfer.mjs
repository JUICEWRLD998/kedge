import { token, users, api, GW, USDC } from './lib.mjs';
const tok = await token(); const u = users();
const to = u.book.wallets.find(w => w.chain_family === 'solana').address;
for (const q of ['3.5','4','4.5']) {
  const c = await api(tok, 'POST', `${GW}/transfers`, { asset_id: USDC, qty: q, qty_unit: 'base', to }, u.spike.user_id);
  console.log(q, c.status, c.body.code || c.body.status, c.body.id || '');
}
