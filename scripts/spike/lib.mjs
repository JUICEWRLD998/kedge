import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createPrivateKey, sign, randomBytes } from 'node:crypto';
const root = new URL('../../', import.meta.url);
const k = JSON.parse(readFileSync(new URL('.keys/tm-org.jwk.json', root)));
export async function token() {
  const ts = Math.floor(Date.now() / 1000);
  const sig = sign('sha256', Buffer.from(`${k.key_id}.${ts}`), { key: createPrivateKey({ key: k.private_key, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }).toString('base64url');
  const r = await fetch('https://api.truemarkets.co/v1/auth/api-key/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key_id: k.key_id, timestamp: ts, signature: sig }) });
  return (await r.json()).access_token;
}
export const ORG = '67f91008-dd5d-4b79-94d9-ceb8ea586b71';
export const GW = 'https://api.truemarkets.co/v1/gateway';
export async function api(tok, method, url, body, onBehalf) {
  const r = await fetch(url, { method, headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json', ...(onBehalf ? { 'TM-On-Behalf-Of': onBehalf } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j };
}
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
export const USDC = 'ef4f2f65-e74a-4aa8-8581-4327c377c9bc';
export const SPYX = '0016331d-4c93-4dcd-87d5-12e0ff36f931';
export const users = () => JSON.parse(readFileSync(new URL('.keys/spike-users.json', root)));
export function stamp(u, payload) {
  const sig = p256.sign(sha256(Buffer.from(payload, 'utf8')), Buffer.from(u.priv, 'hex'), { prehash: false, lowS: true, format: 'der' });
  const der = Buffer.from(sig).toString('hex');
  return Buffer.from(JSON.stringify({ publicKey: u.pub, signature: der, scheme: 'SIGNATURE_SCHEME_TK_API_P256' })).toString('base64url');
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function sendTransfer(tok, fromName, assetId, qty, to) {
  const U = users()[fromName];
  const c = await api(tok, 'POST', `${GW}/transfers`, { asset_id: assetId, qty, qty_unit: 'base', to }, U.user_id);
  console.log('create', c.status, JSON.stringify(c.body).slice(0, 400));
  if (c.status >= 300) throw new Error('create failed');
  const t = c.body;
  if (t.to !== to || t.status !== 'awaiting_signature') throw new Error(`prepared check failed to=${t.to} status=${t.status}`);
  const signatures = t.payloads.map(p => stamp(U, p.payload));
  const t0 = Date.now();
  const e = await api(tok, 'POST', `${GW}/transfers/${t.id}/execute`, { signatures, auth_type: 'api_key' }, U.user_id);
  console.log('execute', e.status, JSON.stringify(e.body).slice(0, 300));
  if (e.status >= 300) throw new Error('execute failed');
  for (let i = 0; i < 90; i++) {
    await sleep(2000);
    const g = await api(tok, 'GET', `${GW}/transfers/${t.id}`, null, U.user_id);
    if (['completed', 'failed'].includes(g.body.status)) { console.log('FINAL', g.body.status, ((Date.now() - t0) / 1000).toFixed(1) + 's', g.body.tx_hash, g.body.explorer_url, g.body.fee, g.body.failure_reason || ''); return g.body; }
  }
  throw new Error('timeout, read status before retry: ' + t.id);
}
