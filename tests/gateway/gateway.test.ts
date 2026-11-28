import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateKeyPairSync, createPublicKey, verify } from 'node:crypto';
import { makeSignature, orgIdFromToken, invalidateToken } from '@/lib/gateway/auth';
import { deps } from '@/lib/gateway/http';
import { GatewayError } from '@/lib/gateway/errors';
import { createUser } from '@/lib/gateway/users';
import { createOrder, executeOrder } from '@/lib/gateway/orders';
import { getQuote } from '@/lib/gateway/quotes';
import { getBalances, availableUnits } from '@/lib/gateway/balances';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = privateKey.export({ format: 'jwk' });
const jwt = (orgId: string) => `h.${Buffer.from(JSON.stringify({ tm: { organization_id: orgId } })).toString('base64url')}.s`;

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

let calls: { url: string; init: RequestInit }[] = [];
function stubFetch(handler: (url: string, init: RequestInit) => Response) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url.endsWith('/v1/auth/api-key/token')) return json(200, { access_token: jwt('org-1'), token_type: 'Bearer', expires_in: 3720 });
    return handler(url, init);
  }));
}

beforeEach(() => {
  calls = [];
  invalidateToken();
  process.env.TM_KEY_ID = 'key-1';
  process.env.TM_PRIVATE_KEY_JWK = JSON.stringify(jwk);
  deps.sleep = async () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('auth', () => {
  it('signs {key_id}.{timestamp} with ES256 in raw r||s that verifies', () => {
    const sig = Buffer.from(makeSignature('key-1', jwk, 1_700_000_000), 'base64url');
    expect(sig.length).toBe(64);
    expect(verify('sha256', Buffer.from('key-1.1700000000'), { key: createPublicKey(privateKey), dsaEncoding: 'ieee-p1363' }, sig)).toBe(true);
  });
  it('reads the org id from the tm.organization_id claim', () => expect(orgIdFromToken(jwt('org-9'))).toBe('org-9'));
  it('mints once and reuses the token across calls', async () => {
    stubFetch(() => json(200, { qty: '1', price: '2', notional: '2', fee: '0' }));
    await getQuote({ userId: 'u', assetId: 'a', qty: '1', qtyUnit: 'base', side: 'sell' });
    await getQuote({ userId: 'u', assetId: 'a', qty: '1', qtyUnit: 'base', side: 'sell' });
    expect(calls.filter(c => c.url.endsWith('/token')).length).toBe(1);
  });
});

describe('calls', () => {
  it('a quote carries TM-On-Behalf-Of and parses the real shape', async () => {
    stubFetch(() => json(200, { qty: '0.0019', price: '730.76', notional: '1.388449', fee: '0.006977' }));
    const q = await getQuote({ userId: 'user-7', assetId: 'asset', qty: '0.0019', qtyUnit: 'base', side: 'sell' });
    expect(q.price).toBe('730.76');
    const h = calls[1].init.headers as Record<string, string>;
    expect(h['TM-On-Behalf-Of']).toBe('user-7');
    expect(h.authorization).toMatch(/^Bearer /);
  });
  it('a buy order is a market DeFi order in quote units, a sell is in base units', async () => {
    stubFetch(() => json(201, { order_id: 'o1', status: 'initialized', payloads: [], quote: { qty: '1', issues: [] } }));
    await createOrder({ userId: 'u', assetId: 'a', side: 'buy', qty: '1.40' });
    await createOrder({ userId: 'u', assetId: 'a', side: 'sell', qty: '0.0019' });
    const [buy, sell] = [calls[1], calls[2]].map(c => JSON.parse(c.init.body as string));
    expect(buy).toMatchObject({ qty_unit: 'quote', type: 'market', venue: 'defi', side: 'buy' });
    expect(sell).toMatchObject({ qty_unit: 'base', type: 'market', venue: 'defi', side: 'sell' });
  });
  it('a response with the wrong shape fails loudly instead of guessing', async () => {
    stubFetch(() => json(200, { nonsense: true }));
    await expect(getQuote({ userId: 'u', assetId: 'a', qty: '1', qtyUnit: 'base', side: 'buy' })).rejects.toMatchObject({ type: 'bad_shape' });
  });
  it('maps an API error to a GatewayError with its code and request id', async () => {
    stubFetch(() => json(400, { type: 'invalid_argument', code: 'amount_below_minimum', message: 'transfer amount is below minimum transfer size', request_id: 'r-1' }));
    const e = await getQuote({ userId: 'u', assetId: 'a', qty: '1', qtyUnit: 'base', side: 'buy' }).catch(x => x);
    expect(e).toBeInstanceOf(GatewayError);
    expect(e).toMatchObject({ status: 400, code: 'amount_below_minimum', requestId: 'r-1' });
  });
});

describe('retries', () => {
  it('create user resends the same body after a 503 and succeeds', async () => {
    let n = 0;
    stubFetch(() => (++n < 3 ? json(503, { type: 'unavailable', message: 'wallet step unfinished' }) : json(201, { user_id: 'u1', external_ref_id: 'e', created_at: 't', wallets: [{ address: 'A', chain_family: 'solana' }] })));
    const u = await createUser({ externalRefId: 'e', signerPublicKey: '02' + 'ab'.repeat(32) });
    expect(u.user_id).toBe('u1');
    const bodies = calls.filter(c => c.url.includes('/users')).map(c => c.init.body);
    expect(bodies.length).toBe(3);
    expect(new Set(bodies).size).toBe(1);
  });
  it('gives up after the retry budget and raises the 503', async () => {
    stubFetch(() => json(503, { type: 'unavailable', message: 'down' }));
    await expect(createUser({ externalRefId: 'e', signerPublicKey: '02' + 'ab'.repeat(32) })).rejects.toMatchObject({ status: 503 });
  });
  it('re-mints the token once on a 401 and retries', async () => {
    let n = 0;
    stubFetch(() => (++n === 1 ? json(401, { type: 'unauthenticated', message: 'unauthorized' }) : json(200, { data: [] })));
    expect(await getBalances('u')).toEqual([]);
    expect(calls.filter(c => c.url.endsWith('/token')).length).toBe(2);
  });
  it('never retries an order execute, because a second execute could double-submit', async () => {
    stubFetch(() => json(503, { type: 'unavailable', message: 'x' }));
    await expect(executeOrder({ userId: 'u', orderId: 'o', signatures: ['s'] })).rejects.toMatchObject({ status: 503 });
    expect(calls.filter(c => c.url.includes('/execute')).length).toBe(1);
  });
});

describe('balances', () => {
  const rows = [{ symbol: 'USDC', total: '0.6', available: '0.6' }, { symbol: 'SPYX', total: '0.00189732', available: '0.00189732' }];
  it('reads exact units', () => {
    expect(availableUnits(rows, 'SPYX', 8)).toBe(189_732n);
    expect(availableUnits(rows, 'USDC', 6)).toBe(600_000n);
    expect(availableUnits(rows, 'NVDAX', 8)).toBe(0n);
  });
});
