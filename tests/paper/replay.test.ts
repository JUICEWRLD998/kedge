import { describe, it, expect } from 'vitest';
import { open, startingShares, view, type Account, type PriceCtx, type SaleQuote } from '@/lib/paper/engine';
import { replay, weekendPath, scalePath, pathMoves, type Candle } from '@/lib/paper/replay';

const FRI = Date.parse('2026-11-20T21:00:00Z');
const H = 3_600_000;
const ANCHOR = 720_000_000_000n;
const price: PriceCtx = { anchor: { ok: true, priceNano: ANCHOR, method: 'perp', used: ['perp'], skipped: [] }, state: 'closed' };

/** Fixture weekend: 64 hourly candles drifting up +3.3% by Monday, like 2026-11-20. */
const candles: Candle[] = Array.from({ length: 64 }, (_, i) => {
  const r = (k: number) => 1 + 0.033 * (k / 64);
  return { t: FRI + i * H, o: 7000 * r(i), c: 7000 * r(i + 1) };
});

const setup = (principal = 1_700_000_000n) => {
  const acct: Account = { id: 'a', sharesUnits: startingShares(5000, ANCHOR), cashMicro: 0n };
  const r = open({ account: acct, openLoans: 0, principalMicro: principal, sharesUnits: acct.sharesUnits, price, now: new Date(FRI), id: 'l' });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
};
const quoteAtDiscount = (bp: bigint) => async (shares: bigint, a: bigint): Promise<SaleQuote> => {
  const px = (a * (10_000n - bp)) / 10_000n;
  const gross = (shares * px) / 10n ** 11n;
  return { priceNano: px, feeMicro: (gross * 50n) / 10_000n, source: 'gateway-quote', quotedAt: new Date(FRI), raw: { id: 'fixture' } };
};
const real = weekendPath(candles, FRI, FRI + 63 * H);

describe('weekend path', () => {
  it('starts at 1 and ends on the last close', () => {
    expect(real[0]).toEqual({ t: FRI, ratio: 1 });
    expect(real.length).toBeGreaterThan(60);
    expect(pathMoves(real).endBp).toBeGreaterThan(300);
  });
  it('mirror and multiplier flip and stretch the move; ratio never reaches zero', () => {
    expect(pathMoves(scalePath(real, 10, true)).lowBp).toBeLessThan(-3000);
    expect(Math.min(...scalePath(real, 1000, true).map(x => x.ratio))).toBeGreaterThanOrEqual(0.01);
    expect(scalePath(real, 1, false)).toEqual(real);
  });
  it('is empty when there is no data in range (control)', () => expect(weekendPath(candles, 0, 1)).toEqual([]));
});

describe('replay', () => {
  const path = scalePath(real, 17, true); // about -56% by Monday: a $1,700 loan on $5,000 ends near 77% LTV, past the 70% line
  it('does not sell on the real, unscaled weekend (it went up)', async () => {
    const { account, loan } = setup();
    const out = await replay({ account, loan, path: real, startAnchorNano: ANCHOR, quote: quoteAtDiscount(75n) });
    expect(out.sold).toBe(false);
    expect(out.loan.status).toBe('open');
  });
  it('sells at the first frame that reaches the sale line, and not before', async () => {
    const { account, loan } = setup();
    const out = await replay({ account, loan, path, startAnchorNano: ANCHOR, quote: quoteAtDiscount(75n) });
    expect(out.sold).toBe(true);
    const i = out.frames.findIndex(f => f.sale);
    for (const f of out.frames.slice(0, i)) expect(f.ltvBps).toBeLessThan(7000);
    const before = view({ ...loan, accrualAt: new Date(FRI) }, out.frames[i].anchorNano, 'closed', new Date(out.frames[i].t));
    expect(before.ltvBps).toBeGreaterThanOrEqual(7000);
    expect(out.frames[i].sale!.source).toBe('gateway-quote');
    expect(out.frames[i].sale!.raw).toEqual({ id: 'fixture' });
  });
  it('sells just enough: loan back near the 50% target, shares kept', async () => {
    const { account, loan } = setup();
    const out = await replay({ account, loan, path, startAnchorNano: ANCHOR, quote: quoteAtDiscount(75n) });
    const f = out.frames.find(x => x.sale)!;
    expect(f.sale!.closed).toBe(false);
    expect(f.ltvBps).toBeLessThanOrEqual(5100);
    expect(f.ltvBps).toBeGreaterThan(4000);
    expect(out.loan.sharesUnits).toBeGreaterThan(0n);
    expect(out.loan.sharesUnits).toBeLessThan(loan.sharesUnits);
  });
  it('conserves value: what the sale pays out never exceeds the gross, and loses only the fee', async () => {
    const { account, loan } = setup();
    const out = await replay({ account, loan, path, startAnchorNano: ANCHOR, quote: quoteAtDiscount(75n) });
    const s = out.frames.find(x => x.sale)!.sale!;
    const gross = (s.sellShares * s.priceNano) / 10n ** 11n;
    const paid = s.paidToDebtMicro + s.surplusMicro;
    expect(paid).toBeLessThanOrEqual(gross);
    expect(gross - paid).toBeLessThanOrEqual((gross * 51n) / 10_000n);
  });
  it('a deep crash on a small loan closes it and hands the rest back', async () => {
    const { account, loan } = setup(1_000_000_000n);
    const out = await replay({ account, loan, path: scalePath(real, 25, true), startAnchorNano: ANCHOR, quote: quoteAtDiscount(75n) });
    expect(out.sold).toBe(true);
    expect(out.account.cashMicro + out.account.sharesUnits).toBeGreaterThan(0n);
  });
  it('refuses to sell when the quote is more than 1.5% under the anchor (R5): the loan stays open', async () => {
    const { account, loan } = setup();
    const out = await replay({ account, loan, path, startAnchorNano: ANCHOR, quote: quoteAtDiscount(400n) });
    expect(out.sold).toBe(false);
    expect(out.loan.status).toBe('open');
  });
  it("never mutates the caller's loan or account", async () => {
    const { account, loan } = setup();
    const j = () => JSON.stringify({ a: account, l: loan }, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
    const snap = j();
    await replay({ account, loan, path, startAnchorNano: ANCHOR, quote: quoteAtDiscount(75n) });
    expect(j()).toBe(snap);
  });
});
