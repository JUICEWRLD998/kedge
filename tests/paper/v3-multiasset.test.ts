import { describe, it, expect } from 'vitest';
import { CATALOG, buyGuardOk, requireCatalogAsset } from '@/lib/credit/catalog';
import { open, view, minSharesForLoan, startingShares, type Account, type PriceCtx } from '@/lib/paper/engine';
import { computePoolMetrics, validateEarnDeposit, validateEarnWithdraw } from '@/lib/paper/earn';

const T0 = new Date('2026-12-10T12:00:00Z');
const price = (nano: bigint, state: 'open' | 'closed' = 'closed'): PriceCtx => ({
  anchor: { ok: true, priceNano: nano, method: 'perp', used: ['perp'], skipped: [] },
  state,
});

describe('v3 multi-asset catalog and risk tiers', () => {
  it('enforces tighter closed-market LTV on NVDAX (25%) and TSLAX (20%) than SPYX (35%)', () => {
    const nvda = requireCatalogAsset('NVDAX');
    const tsla = requireCatalogAsset('TSLAX');
    const nvdaPx = 150_000_000_000n; // $150
    const tslaPx = 400_000_000_000n; // $400

    const acct: Account = {
      id: 'multi',
      sharesUnits: 0n,
      cashMicro: 0n,
      holdings: {
        NVDAX: startingShares(4000, nvdaPx), // $4,000 NVDAX -> 25% closed = $1,000 max
        TSLAX: startingShares(5000, tslaPx), // $5,000 TSLAX -> 20% closed = $1,000 max
      },
    };

    // NVDAX: $1,100 refused (over 25% closed), $950 allowed
    expect(open({ account: acct, openLoans: 0, symbol: 'NVDAX', risk: nvda.risk, principalMicro: 1_100_000_000n, sharesUnits: acct.holdings!.NVDAX, price: price(nvdaPx, 'closed'), now: T0, id: 'n1' })).toMatchObject({ ok: false, code: 'R3' });
    const nOk = open({ account: acct, openLoans: 0, symbol: 'NVDAX', risk: nvda.risk, principalMicro: 950_000_000n, sharesUnits: acct.holdings!.NVDAX, price: price(nvdaPx, 'closed'), now: T0, id: 'n2' });
    expect(nOk.ok).toBe(true);
    if (nOk.ok) {
      expect(nOk.loan.aprBps).toBe(1050);
      expect(nOk.loan.liqThresholdBps).toBe(6500);
    }

    // TSLAX: $1,050 refused (over 20% closed), $990 allowed
    expect(open({ account: acct, openLoans: 0, symbol: 'TSLAX', risk: tsla.risk, principalMicro: 1_050_000_000n, sharesUnits: acct.holdings!.TSLAX, price: price(tslaPx, 'closed'), now: T0, id: 't1' })).toMatchObject({ ok: false, code: 'R3' });
    expect(open({ account: acct, openLoans: 0, symbol: 'TSLAX', risk: tsla.risk, principalMicro: 990_000_000n, sharesUnits: acct.holdings!.TSLAX, price: price(tslaPx, 'closed'), now: T0, id: 't2' }).ok).toBe(true);
  });

  it('refuses closed-market credit on SGOVX (no 24/7 perp) while allowing 70% LTV when NYSE is open', () => {
    const sgov = requireCatalogAsset('SGOVX');
    const px = 100_000_000_000n;
    const acct: Account = { id: 'a', sharesUnits: 0n, cashMicro: 0n, holdings: { SGOVX: startingShares(1000, px) } };
    expect(open({ account: acct, openLoans: 0, symbol: 'SGOVX', risk: sgov.risk, principalMicro: 100_000_000n, sharesUnits: acct.holdings!.SGOVX, price: price(px, 'closed'), now: T0, id: 's1' })).toMatchObject({ ok: false, code: 'R3' });
    expect(open({ account: acct, openLoans: 0, symbol: 'SGOVX', risk: sgov.risk, principalMicro: 650_000_000n, sharesUnits: acct.holdings!.SGOVX, price: price(px, 'open'), now: T0, id: 's2' }).ok).toBe(true);
  });

  it('supports partial-pledge loans so leftover shares remain free for a second loan', () => {
    const gld = requireCatalogAsset('GLDX');
    const px = 250_000_000_000n;
    const total = startingShares(4000, px); // $4,000 GLDX
    const acct: Account = { id: 'p', sharesUnits: 0n, cashMicro: 0n, holdings: { GLDX: total } };
    const need1 = minSharesForLoan(500_000_000n, px, 'closed', gld.risk);
    expect(need1).toBeLessThan(total);

    const loan1 = open({ account: acct, openLoans: 0, symbol: 'GLDX', risk: gld.risk, principalMicro: 500_000_000n, sharesUnits: need1, price: price(px, 'closed'), now: T0, id: 'g1' });
    expect(loan1.ok).toBe(true);
    if (!loan1.ok) return;
    expect(loan1.account.holdings!.GLDX).toBe(total - need1);
    expect(view(loan1.loan, px, 'closed', T0).ltvBps).toBeLessThanOrEqual(3500);

    // Second loan on remaining free GLDX succeeds!
    const loan2 = open({ account: loan1.account, openLoans: 1, symbol: 'GLDX', risk: gld.risk, principalMicro: 500_000_000n, sharesUnits: need1, price: price(px, 'closed'), now: T0, id: 'g2' });
    expect(loan2.ok).toBe(true);
  });

  it('lists 12 curated assets with unique symbols and listing IDs', () => {
    expect(CATALOG.length).toBe(12);
    expect(new Set(CATALOG.map(a => a.symbol)).size).toBe(12);
    expect(new Set(CATALOG.map(a => a.listingId)).size).toBe(12);
  });
});

describe('v3 anchored buy price guard (R13)', () => {
  it('passes quotes within 150 bp of fair anchor and blocks unanchored weekend spikes', () => {
    const anchor = 150_000_000_000n; // $150
    expect(buyGuardOk(151_500_000_000n, anchor).ok).toBe(true); // +1.00% ok
    expect(buyGuardOk(149_000_000_000n, anchor).ok).toBe(true); // below anchor ok
    const spike = buyGuardOk(165_000_000_000n, anchor); // +10% stale pool spike
    expect(spike.ok).toBe(false);
    expect(spike.overBps).toBe(1000n);
  });
});

describe('v3 two-sided Earn Pool & R12 liquidity coupling', () => {
  it('computes utilization, dynamic saver APY (85% split), and overcollateralization ratio', () => {
    const m = computePoolMetrics({
      seedMicro: 100_000_000_000n, // $100k
      saverDepositsMicro: 100_000_000_000n, // +$100k => $200k TVL
      openLoans: [
        { principalMicro: 100_000_000_000n, aprBps: 1000, collateralMicro: 250_000_000_000n }, // $100k borrowed @ 10%
      ],
    });
    expect(m.totalLiquidityMicro).toBe(200_000_000_000n);
    expect(m.availableMicro).toBe(100_000_000_000n);
    expect(m.utilizationBps).toBe(5000); // 50%
    expect(m.liveSaverApyBps).toBe(425); // 50% * 10% * 85% = 4.25%
    expect(m.backingRatioBps).toBe(25000); // 250%
  });

  it('refuses a loan with R12 when the Earn Pool lacks available USDC', () => {
    const spyx = requireCatalogAsset('SPYX');
    const px = 720_000_000_000n;
    const acct: Account = { id: 'b', sharesUnits: startingShares(5000, px), cashMicro: 0n };
    const r = open({
      account: acct, openLoans: 0, symbol: 'SPYX', risk: spyx.risk,
      principalMicro: 1_000_000_000n, sharesUnits: acct.sharesUnits,
      price: price(px, 'open'), now: T0, id: 'l1',
      poolAvailableMicro: 500_000_000n, // only $500 left in pool
    });
    expect(r).toMatchObject({ ok: false, code: 'R12' });
  });

  it('prevents bank-run withdrawals above available pool liquidity', () => {
    expect(validateEarnDeposit(500_000_000n, 600_000_000n).ok).toBe(false);
    expect(validateEarnDeposit(500_000_000n, 100_000_000n).ok).toBe(true);
    expect(validateEarnWithdraw(1_000_000_000n, 400_000_000n, 500_000_000n).ok).toBe(false);
    expect(validateEarnWithdraw(1_000_000_000n, 400_000_000n, 300_000_000n).ok).toBe(true);
  });
});
