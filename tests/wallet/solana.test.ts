import { describe, it, expect } from 'vitest';
import { isSolanaAddress, spyxBalance, SPYX_MINT } from '@/lib/wallet/solana';

const OWNER = 'DRP7jfmxCuPoheBMBmzBP4GPeUDkYTrDrs9XG5ricJqU';
const reply = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const acct = (amount: string) => ({ account: { data: { parsed: { info: { tokenAmount: { amount } } } } } });

describe('wallet', () => {
  it('address check accepts a real address and refuses junk (planted controls)', () => {
    expect(isSolanaAddress(OWNER)).toBe(true);
    expect(isSolanaAddress(SPYX_MINT)).toBe(true);
    for (const bad of ['', 'abc', OWNER + '0', 'O' + OWNER.slice(1), '0x' + 'a'.repeat(40), ' ' + OWNER]) expect(isSolanaAddress(bad)).toBe(false);
  });
  it('sums SPYX over all of the address\'s token accounts', async () => {
    const r = await spyxBalance(OWNER, reply({ result: { value: [acct('189732'), acct('653965015')] } }));
    expect(r).toEqual({ ok: true, units: 654154747n });
  });
  it('no token account is a real zero, not an error', async () => {
    expect(await spyxBalance(OWNER, reply({ result: { value: [] } }))).toEqual({ ok: true, units: 0n });
  });
  it('asks only for the SPYX mint', async () => {
    let sent = '';
    await spyxBalance(OWNER, (async (_u: unknown, init: RequestInit) => { sent = String(init.body); return new Response('{"result":{"value":[]}}'); }) as unknown as typeof fetch);
    expect(sent).toContain(SPYX_MINT);
    expect(sent).toContain(OWNER);
  });
  it('a dead network, an HTTP error and an RPC error each say so instead of showing zero', async () => {
    expect((await spyxBalance(OWNER, (async () => { throw new Error('down'); }) as unknown as typeof fetch)).ok).toBe(false);
    expect((await spyxBalance(OWNER, reply({}, 503))).ok).toBe(false);
    expect((await spyxBalance(OWNER, reply({ error: { code: -32602 } }))).ok).toBe(false);
  });
});
