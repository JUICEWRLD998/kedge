import { readFileSync } from 'node:fs';
import { createPrivateKey, sign } from 'node:crypto';
const k = JSON.parse(readFileSync(new URL('../../.keys/tm-org.jwk.json', import.meta.url)));
const key = createPrivateKey({ key: k.private_key, format: 'jwk' });
const ts = Math.floor(Date.now() / 1000);
const sig = sign('sha256', Buffer.from(`${k.key_id}.${ts}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
const r = await fetch('https://api.truemarkets.co/v1/auth/api-key/token', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ key_id: k.key_id, timestamp: ts, signature: sig }),
});
const j = await r.json();
console.log('status', r.status, Object.keys(j));
if (j.access_token) {
  const c = JSON.parse(Buffer.from(j.access_token.split('.')[1], 'base64url'));
  console.log('claims', JSON.stringify(c));
}
else console.log(JSON.stringify(j));
