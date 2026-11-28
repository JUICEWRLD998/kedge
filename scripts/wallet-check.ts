// Live check of POST /api/wallet against a running server, with a planted over-limit control.
// Run: node --env-file=.env.local --experimental-strip-types scripts/wallet-check.ts http://localhost:3107
import { webcrypto, createHash } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { compressSpki } from '../lib/signer/der.ts';

const base = process.argv[2] ?? 'http://localhost:3107';
const sql = neon(process.env.DATABASE_URL!);
const salt = process.env.KEDGE_MASTER_SECRET!;
const hashOf = (ip: string) => createHash('sha256').update(`${salt}:${ip}`).digest('hex');
const post = (body: unknown, ip: string) =>
  fetch(`${base}/api/wallet`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(body) });
const newPub = async () => {
  const k = (await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair;
  return compressSpki(new Uint8Array(await webcrypto.subtle.exportKey('spki', k.publicKey)));
};

const ip = '203.0.113.' + Math.floor(Math.random() * 200);
const pub = await newPub();

const a = await post({ signerPublicKey: pub }, ip);
const aj = await a.json();
console.log('create      ', a.status, aj.existing === false && aj.solanaAddress ? 'new wallet ' + aj.solanaAddress : JSON.stringify(aj));

const b = await post({ signerPublicKey: pub }, ip);
const bj = await b.json();
console.log('same key    ', b.status, bj.existing === true && bj.borrowerId === aj.borrowerId ? 'same wallet, no quota used' : JSON.stringify(bj));

const c = await post({ signerPublicKey: 'nothex' }, ip);
console.log('bad key     ', c.status, (await c.json()).error);

// Control: fill another IP's quota, then a new key from it must get 429 without reaching True Markets.
const ip2 = '198.51.100.' + Math.floor(Math.random() * 200);
await sql`insert into preview_wallets (ip_hash, day, count) values (${hashOf(ip2)}, current_date, 5)`;
const d = await post({ signerPublicKey: await newPub() }, ip2);
console.log('over limit  ', d.status, (await d.json()).error);

await sql`delete from borrowers where id = ${aj.borrowerId}`;
await sql`delete from preview_wallets where ip_hash in (${hashOf(ip)}, ${hashOf(ip2)})`;
console.log('cleaned up');
