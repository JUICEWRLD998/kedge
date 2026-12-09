// P0a: can the current org key mint a token on UAT, and does POST /paper/deposits give a paper balance?
import { readFileSync, writeFileSync } from 'node:fs';
import { createPrivateKey, sign } from 'node:crypto';
const k = JSON.parse(readFileSync(new URL('../../.keys/tm-org.jwk.json', import.meta.url)));
const UAT = 'https://api.uat.truemarkets.co';
const out = { ran_at: new Date().toISOString(), steps: [] };
const log = (name, status, body) => { out.steps.push({ name, status, body }); console.log(name, status, JSON.stringify(body).slice(0, 400)); };
const ts = Math.floor(Date.now() / 1000);
const sig = sign('sha256', Buffer.from(`${k.key_id}.${ts}`), { key: createPrivateKey({ key: k.private_key, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }).toString('base64url');
const r = await fetch(`${UAT}/v1/auth/api-key/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key_id: k.key_id, timestamp: ts, signature: sig }) });
const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
log('uat token', r.status, j && j.access_token ? { ok: true } : j);
if (j && j.access_token) {
  const h = { authorization: `Bearer ${j.access_token}`, 'content-type': 'application/json' };
  for (const [name, path, method, body] of [
    ['uat assets', '/v1/gateway/assets', 'GET'],
    ['uat paper deposits (empty body probe)', '/v1/gateway/paper/deposits', 'POST', {}],
  ]) {
    const x = await fetch(UAT + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const tx = await x.text(); let jx; try { jx = JSON.parse(tx); } catch { jx = tx; }
    log(name, x.status, jx);
  }
}
out.verdict = out.steps[0].status === 200 ? 'token minted; read steps for paper deposit result' : 'FAIL: key not valid on UAT';
console.log(out.verdict);
writeFileSync(new URL('../../evidence/p0-v2-a-uat.json', import.meta.url), JSON.stringify(out, null, 1));
