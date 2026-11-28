import { p256 } from '@noble/curves/nist.js';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { token, api, ORG } from './lib.mjs';
const f = new URL('../../.keys/spike-users.json', import.meta.url);
const db = existsSync(f) ? JSON.parse(readFileSync(f)) : {};
const tok = await token();
for (const name of ['spike', 'book', 'collateral-spike']) {
  if (!db[name]) { const priv = p256.utils.randomSecretKey(); db[name] = { priv: Buffer.from(priv).toString('hex'), pub: Buffer.from(p256.getPublicKey(priv, true)).toString('hex') }; }
  const r = await api(tok, 'POST', `https://api.truemarkets.co/v1/account/organizations/${ORG}/users`, { external_ref_id: `kedge-${name}`, signer_public_key: db[name].pub });
  console.log(name, r.status, JSON.stringify(r.body));
  if (r.body.user_id) { db[name].user_id = r.body.user_id; db[name].wallets = r.body.wallets; }
}
writeFileSync(f, JSON.stringify(db, null, 1));
