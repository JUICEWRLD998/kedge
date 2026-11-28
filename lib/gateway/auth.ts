import { createPrivateKey, sign } from 'node:crypto';
import { GatewayError } from './errors';

type Cached = { token: string; orgId: string; mintedAtMs: number };
let cached: Cached | null = null;

const REMINT_AFTER_MS = 50 * 60 * 1000; // tokens last 1 h and have no refresh, so mint at 50 min

export const origin = () => process.env.TM_API_ORIGIN ?? 'https://api.truemarkets.co';

/** ES256 over `{key_id}.{timestamp}`, raw r||s, base64url. */
export function makeSignature(keyId: string, jwk: JsonWebKey, timestamp: number): string {
  const key = createPrivateKey({ key: jwk, format: 'jwk' });
  return sign('sha256', Buffer.from(`${keyId}.${timestamp}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}

export function orgIdFromToken(token: string): string {
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  const id = claims?.tm?.organization_id;
  if (typeof id !== 'string') throw new Error('token has no tm.organization_id claim');
  return id;
}

export function invalidateToken() {
  cached = null;
}

export async function getAuth(now: () => number = Date.now): Promise<{ token: string; orgId: string }> {
  if (cached && now() - cached.mintedAtMs < REMINT_AFTER_MS) return cached;
  const keyId = process.env.TM_KEY_ID;
  const rawKey = process.env.TM_PRIVATE_KEY_JWK;
  if (!keyId || !rawKey) throw new Error('TM_KEY_ID and TM_PRIVATE_KEY_JWK must be set');
  const timestamp = Math.floor(now() / 1000);
  const signature = makeSignature(keyId, JSON.parse(rawKey), timestamp);
  const res = await fetch(`${origin()}/v1/auth/api-key/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ key_id: keyId, timestamp, signature }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || typeof body.access_token !== 'string') {
    throw new GatewayError(res.status, body.type ?? 'auth', body.code, body.message ?? 'token mint failed', body.request_id);
  }
  cached = { token: body.access_token, orgId: orgIdFromToken(body.access_token), mintedAtMs: now() };
  return cached;
}
