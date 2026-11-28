import { token, users, api, GW } from './lib.mjs';
const tok = await token(); const u = users().spike;
for (const pm of ['COINBASE', 'PAYPAL']) for (const amount of ['0.5', '0.6', '2']) {
  const r = await api(tok, 'POST', `${GW}/ramps`, { payment_method: pm, direction: 'offramp', amount }, u.user_id);
  console.log(pm, amount, r.status, JSON.stringify(r.body).slice(0, 350));
}
