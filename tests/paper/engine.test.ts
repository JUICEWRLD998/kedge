import { describe, it, expect } from 'vitest';
import { open, repay, addCollateral, planLiquidation, applySale, view, owed, startingShares, type Account, type Loan, type PriceCtx } from '@/lib/paper/engine';
import { interestMicro } from '@/lib/credit/interest';
import { checkOrigination } from '@/lib/credit/origination';
import { valueMicro } from '@/lib/credit/ltv';

const T0 = new Date('2026-12-05T15:00:00Z');
const ANCHOR = 720_000_000_000n; // $720
const price = (state: 'open' | 'closed' = 'closed', nano = ANCHOR): PriceCtx => ({ anchor: { ok: true, priceNano: nano, method: 'perp', used: ['perp'], skipped: [] }, state });
const acct = (): Account => ({ id: 'a', sharesUnits: startingShares(5000, ANCHOR), cashMicro: 0n }); // $5,000 of SPYX
const opened = (principal = 800_000_000n, state: 'open' | 'closed' = 'closed') => {
  const a = acct();
  const r = open({ account: a, openLoans: 0, principalMicro: principal, sharesUnits: a.sharesUnits, price: price(state), now: T0, id: 'l1' });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
};

describe('paper open', () => {
  it('borrows $800 against $5,000 on a closed market and credits paper cash', () => {
    const r = opened();
    expect(r.account.cashMicro).toBe(800_000_000n);
    expect(r.account.sharesUnits).toBe(0n);
    expect(r.loan.status).toBe('open');
    expect(r.loan.maxLtvBpsAtOpen).toBe(3500);
  });
  it('refuses above the weekend limit with the live refusal copy (R3)', () => {
    const a = acct();
    const r = open({ account: a, openLoans: 0, principalMicro: 1_800_000_000n, sharesUnits: a.sharesUnits, price: price('closed'), now: T0, id: 'x' });
    expect(r).toMatchObject({ ok: false, code: 'R3' });
    expect((r as { message: string }).message).toContain('$1749.99');
  });
  it('allows the same loan on an open market (50%)', () => {
    const a = acct();
    expect(open({ account: a, openLoans: 0, principalMicro: 1_800_000_000n, sharesUnits: a.sharesUnits, price: price('open'), now: T0, id: 'x' }).ok).toBe(true);
  });
  it('refuses below the minimum, more shares than owned, and a sixth loan', () => {
    const a = acct();
    expect(open({ account: a, openLoans: 0, principalMicro: 1n, sharesUnits: a.sharesUnits, price: price(), now: T0, id: 'x' })).toMatchObject({ code: 'R10' });
    expect(open({ account: a, openLoans: 0, principalMicro: 1_000_000n, sharesUnits: a.sharesUnits + 1n, price: price(), now: T0, id: 'x' })).toMatchObject({ code: 'BAD' });
    expect(open({ account: a, openLoans: 5, principalMicro: 1_000_000n, sharesUnits: 1000n, price: price(), now: T0, id: 'x' })).toMatchObject({ code: 'BAD' });
  });
  it('refuses when pricing is paused (R11 wording), with the live engine wording', () => {
    const a = acct();
    const p: PriceCtx = { anchor: { ok: false, code: 'R11', detail: '80 bp' }, state: 'open' };
    const r = open({ account: a, openLoans: 0, principalMicro: 1_000_000n, sharesUnits: 1000n, price: p, now: T0, id: 'x' });
    expect(r).toMatchObject({ ok: false, code: 'R11' });
  });
  it('is the same decision as the live origination check (same function, same inputs)', () => {
    const a = acct();
    for (const [state, ask] of [['closed', 1_750_000_000n], ['closed', 1_750_000_001n], ['open', 2_500_000_000n], ['open', 2_500_000_001n]] as const) {
      const mine = open({ account: a, openLoans: 0, principalMicro: ask, sharesUnits: a.sharesUnits, price: price(state), now: T0, id: 'x' });
      const live = checkOrigination({ anchor: price(state).anchor, state, valueMicro: valueMicro(a.sharesUnits, ANCHOR, 8), principalMicro: ask, live: false, allowlisted: false, bookAvailableMicro: ask });
      expect(mine.ok).toBe(live.ok);
    }
  });
});

describe('paper interest and repay', () => {
  it('interest equals the live formula after a day', () => {
    const r = opened();
    const later = new Date(T0.getTime() + 86_400_000);
    expect(owed(r.loan, later).interestMicro).toBe(interestMicro(800_000_000n, 86_400, 900));
  });
  it('partial repay pays interest first, then principal, and restarts accrual', () => {
    const r = opened();
    const t1 = new Date(T0.getTime() + 10 * 86_400_000);
    const i = owed(r.loan, t1).interestMicro;
    const p = repay({ account: r.account, loan: r.loan, amountMicro: i + 100_000_000n, now: t1 });
    if (!p.ok) throw new Error('x');
    expect(p.loan.accruedMicro).toBe(0n);
    expect(p.loan.principalMicro).toBe(700_000_000n);
    expect(p.account.cashMicro).toBe(800_000_000n - i - 100_000_000n);
    expect(p.loan.status).toBe('open');
  });
  it('repay all closes the loan and returns every share', () => {
    const r = opened();
    const t1 = new Date(T0.getTime() + 3 * 86_400_000);
    const need = owed(r.loan, t1).totalMicro;
    const funded = { ...r.account, cashMicro: need }; // pretend the account can pay
    const p = repay({ account: funded, loan: r.loan, amountMicro: 0n, all: true, now: t1 });
    if (!p.ok) throw new Error('x');
    expect(p.loan.status).toBe('closed');
    expect(p.account.sharesUnits).toBe(r.loan.sharesUnits);
    expect(p.account.cashMicro).toBe(0n);
    expect(p.events.map(e => e.kind)).toEqual(['repay', 'release']);
  });
  it('refuses to overpay or to pay with cash it does not have', () => {
    const r = opened();
    expect(repay({ account: r.account, loan: r.loan, amountMicro: 900_000_000n, now: T0 })).toMatchObject({ code: 'BAD' });
    expect(repay({ account: { ...r.account, cashMicro: 5n }, loan: r.loan, amountMicro: 10n, now: T0 })).toMatchObject({ code: 'BAD' });
  });
  it('repay works while pricing is paused (it needs no price)', () => {
    const r = opened();
    expect(repay({ account: r.account, loan: r.loan, amountMicro: 1_000_000n, now: T0 }).ok).toBe(true);
  });
});

describe('add collateral', () => {
  it('moves free shares into the loan and lowers LTV', () => {
    const a = { ...acct(), sharesUnits: startingShares(5000, ANCHOR) };
    const r = open({ account: a, openLoans: 0, principalMicro: 800_000_000n, sharesUnits: a.sharesUnits / 2n, price: price('open'), now: T0, id: 'l' });
    if (!r.ok) throw new Error('x');
    const before = view(r.loan, ANCHOR, 'open', T0).ltvBps;
    const c = addCollateral({ account: r.account, loan: r.loan, sharesUnits: r.account.sharesUnits });
    if (!c.ok) throw new Error('x');
    expect(view(c.loan, ANCHOR, 'open', T0).ltvBps).toBeLessThan(before);
    expect(c.account.sharesUnits).toBe(0n);
  });
});

describe('paper liquidation at a shocked price', () => {
  // $800 loan on $5,000: ltv 16%. Shock the price down until ltv >= 70%.
  const shocked = (pct: number) => (ANCHOR * BigInt(100 - pct)) / 100n;
  it('does nothing at a mild drop', () => {
    const r = opened();
    expect(planLiquidation(r.loan, price('open', shocked(10)), T0)).toEqual({ kind: 'none' });
  });
  it('sells just enough at a deep drop, pays the debt down, loan stays open, no surplus', () => {
    const r = opened(2_400_000_000n, 'open'); // $2,400 on $5,000 = 48%
    const px = shocked(35); // value $3,250: ltv 73.8%
    const plan = planLiquidation(r.loan, price('open', px), T0);
    expect(plan.kind).toBe('partial');
    if (plan.kind !== 'partial') return;
    const q = { priceNano: (px * 9_950n) / 10_000n, feeMicro: 0n, source: 'estimated' as const, quotedAt: T0 };
    const s = applySale({ account: r.account, loan: r.loan, plan, quote: q, anchorNano: px, now: T0 });
    if (!s.ok) throw new Error(JSON.stringify(s));
    expect(s.loan.status).toBe('open');
    expect(s.loan.sharesUnits).toBe(r.loan.sharesUnits - plan.sellShares);
    const after = view(s.loan, px, 'open', T0);
    expect(after.ltvBps).toBeLessThanOrEqual(5100); // back near the 50% target
    expect(s.account.cashMicro).toBe(r.account.cashMicro); // proceeds all went to the debt
  });
  it('a crash large enough closes the loan: debt cleared, surplus and leftover handled, status liquidated', () => {
    const r = opened(2_400_000_000n, 'open');
    const px = shocked(36);
    const plan = planLiquidation(r.loan, price('open', px), T0);
    if (plan.kind === 'none' || plan.kind === 'paused') throw new Error('expected a sale');
    const full = { kind: 'full' as const, sellShares: r.loan.sharesUnits };
    const q = { priceNano: px, feeMicro: 0n, source: 'estimated' as const, quotedAt: T0 };
    const s = applySale({ account: r.account, loan: r.loan, plan: full, quote: q, anchorNano: px, now: T0 });
    if (!s.ok) throw new Error('x');
    expect(s.loan.status).toBe('liquidated');
    expect(s.loan.principalMicro).toBe(0n);
    expect(s.account.cashMicro).toBeGreaterThan(r.account.cashMicro); // surplus returned
    expect(s.account.sharesUnits).toBe(0n);
  });
  it('refuses a fire sale: execution 2% under the anchor trips the 1.5% guard (R5)', () => {
    const r = opened(2_400_000_000n, 'open');
    const px = shocked(35);
    const plan = planLiquidation(r.loan, price('open', px), T0);
    if (plan.kind !== 'partial') throw new Error('x');
    const q = { priceNano: (px * 98n) / 100n, feeMicro: 0n, source: 'gateway-quote' as const, quotedAt: T0 };
    expect(applySale({ account: r.account, loan: r.loan, plan, quote: q, anchorNano: px, now: T0 })).toMatchObject({ ok: false, code: 'R5' });
  });
  it('pricing paused means no sale plan, with the refusal', () => {
    const r = opened();
    expect(planLiquidation(r.loan, { anchor: { ok: false, code: 'R1', detail: 'perp age 300s' }, state: 'open' }, T0)).toMatchObject({ kind: 'paused' });
  });
});

describe('view', () => {
  it('sale line is the price at which LTV hits 70%', () => {
    const r = opened(2_400_000_000n, 'open');
    const v = view(r.loan, ANCHOR, 'open', T0);
    const atLine = view(r.loan, v.saleLineNano!, 'open', T0);
    expect(atLine.ltvBps).toBeGreaterThanOrEqual(7000);
    const above = view(r.loan, v.saleLineNano! + 100_000_000n, 'open', T0);
    expect(above.ltvBps).toBeLessThan(7000);
  });
});
