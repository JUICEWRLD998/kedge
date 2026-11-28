import { describe, it, expect } from 'vitest';
import { settleSale } from '@/lib/engine/settle';
import { isOperator } from '@/lib/engine/auth';
import { formatUnits, parseUnits } from '@/lib/credit/money';
import { defaultSign } from '@/lib/engine/liquidate';

describe('settleSale', () => {
  it('full close: pays the debt, returns the surplus', () => {
    expect(settleSale({ proceedsMicro: 1_380_000n, principalMicro: 400_000n, accruedInterestMicro: 5n, full: true })).toEqual({
      toBookMicro: 400_005n, surplusMicro: 979_995n, shortfallMicro: 0n, interestPaidMicro: 5n, principalPaidMicro: 400_000n, newPrincipalMicro: 0n,
    });
  });
  it('full close that does not cover the debt reports a shortfall, never hides it', () => {
    const s = settleSale({ proceedsMicro: 300_000n, principalMicro: 400_000n, accruedInterestMicro: 5n, full: true });
    expect(s).toMatchObject({ toBookMicro: 300_000n, surplusMicro: 0n, shortfallMicro: 100_005n });
  });
  it('partial: interest is paid before principal', () => {
    const s = settleSale({ proceedsMicro: 150_000n, principalMicro: 400_000n, accruedInterestMicro: 5_000n, full: false });
    expect(s).toMatchObject({ interestPaidMicro: 5_000n, principalPaidMicro: 145_000n, newPrincipalMicro: 255_000n, surplusMicro: 0n });
  });
  it('partial with proceeds under the accrued interest pays only interest', () => {
    const s = settleSale({ proceedsMicro: 2_000n, principalMicro: 400_000n, accruedInterestMicro: 5_000n, full: false });
    expect(s).toMatchObject({ interestPaidMicro: 2_000n, principalPaidMicro: 0n, newPrincipalMicro: 400_000n });
  });
  it('money is conserved: book + surplus equals proceeds, book + shortfall equals the debt', () => {
    for (const proceeds of [0n, 1n, 399_999n, 400_005n, 400_006n, 5_000_000n]) {
      const s = settleSale({ proceedsMicro: proceeds, principalMicro: 400_000n, accruedInterestMicro: 5n, full: true });
      expect(s.toBookMicro + s.surplusMicro).toBe(proceeds);
      expect(s.toBookMicro + s.shortfallMicro).toBe(400_005n);
    }
  });
});

describe('operator auth', () => {
  const secret = 'a'.repeat(32);
  const req = (h?: string) => new Request('http://x', { headers: h ? { 'x-kedge-operator': h } : {} });
  it('accepts the exact secret only', () => {
    expect(isOperator(req(secret), secret)).toBe(true);
    expect(isOperator(req('b'.repeat(32)), secret)).toBe(false);
    expect(isOperator(req(secret + 'x'), secret)).toBe(false);
    expect(isOperator(req(), secret)).toBe(false);
  });
  it('fails closed with no secret or a short one', () => {
    expect(isOperator(req(''), '')).toBe(false);
    expect(isOperator(req('short'), 'short')).toBe(false);
    expect(isOperator(req('undefined'), undefined)).toBe(false);
  });
});

describe('formatUnits', () => {
  it('is the exact inverse of parseUnits', () => {
    for (const [u, d] of [[189_732n, 8], [1n, 8], [100_000_000n, 8], [400_000n, 6], [0n, 8], [5n, 6]] as const) {
      expect(parseUnits(formatUnits(u, d), d)).toBe(u);
    }
    expect(formatUnits(189_732n, 8)).toBe('0.00189732');
    expect(formatUnits(100_000_000n, 8)).toBe('1');
  });
});

describe('server signing', () => {
  const base = { signerPublicKey: '02' + 'ab'.repeat(32) } as any;
  it('refuses to sign for a browser-key wallet', () => expect(() => defaultSign({ ...base, signerKind: 'device_key' }, 'p')).toThrow(/browser/));
  it('refuses without the signer env var', () => {
    const was = process.env.KEDGE_LIVE_SIGNER_PRIV;
    delete process.env.KEDGE_LIVE_SIGNER_PRIV;
    expect(() => defaultSign({ ...base, signerKind: 'server' }, 'p')).toThrow(/not set/);
    if (was) process.env.KEDGE_LIVE_SIGNER_PRIV = was;
  });
});
