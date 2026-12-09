import { PARAMS } from '@/lib/credit/params';
import { loadAccount, defaultDeps, type Deps } from './service';
import { open, owed, view, DECIMALS, type Account, type Loan, type PriceCtx, type SaleQuote } from './engine';
import { replay, type PathPoint } from './replay';

const j = (x: unknown) => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));

type Pick = { account: Account; loan: Loan; hypothetical: boolean } | { error: string };

/** The loan a what-if runs on: one of the user's open loans, or a hypothetical maximum weekend loan on their free shares. */
async function pickLoan(accountId: string, loanId: string | undefined, price: PriceCtx, now: Date, newId: () => string): Promise<Pick> {
  const s = await loadAccount(accountId);
  if (!s) return { error: 'Unknown paper account.' };
  if (loanId) {
    const l = s.loans.find(x => x.id === loanId);
    if (!l || l.status !== 'open') return { error: 'That loan is not open.' };
    const o = owed(l, now);
    return { account: s.account, loan: { ...l, accruedMicro: o.interestMicro, accrualAt: now }, hypothetical: false };
  }
  if (s.account.sharesUnits <= 0n) return { error: 'Every share is pledged. Pick one of your open loans to test.' };
  if (!price.anchor.ok) return { error: 'Pricing is paused right now.' };
  const value = (s.account.sharesUnits * price.anchor.priceNano) / 10n ** BigInt(DECIMALS + 3);
  const principal = (value * BigInt(PARAMS.maxLtvClosedBps)) / 10_000n - 1n;
  const r = open({ account: s.account, openLoans: 0, principalMicro: principal, sharesUnits: s.account.sharesUnits, price, now, id: newId() });
  if (!r.ok) return { error: r.message };
  return { account: r.account, loan: r.loan, hypothetical: true };
}

/** 0 to 60% falls in 2% steps (bp). */
export const STRESS_STEPS = Array.from({ length: 31 }, (_, i) => i * 200);

/**
 * "Monday opens down X%": the loan's health and any sale at each step, from the same engine and today's real anchor.
 * The sale is priced at the anchor less the measured sell spread and labelled estimated; no quote is fetched, nothing is written.
 */
export async function runStress(a: { accountId: string; loanId?: string }, deps: Deps = defaultDeps) {
  const now = deps.now();
  const av = await deps.sharedAnchor();
  if (!av.anchor.ok) return { ok: false as const, message: 'Pricing is paused right now.' };
  const price: PriceCtx = { anchor: av.anchor, state: av.marketState };
  const picked = await pickLoan(a.accountId, a.loanId, price, now, deps.newId);
  if ('error' in picked) return { ok: false as const, message: picked.error };
  const start = av.anchor.priceNano;
  const est = async (shares: bigint, hist: bigint): Promise<SaleQuote> => {
    const px = (hist * 9_925n) / 10_000n;
    const gross = (shares * px) / 10n ** BigInt(DECIMALS + 3);
    return { priceNano: px, feeMicro: (gross * BigInt(PARAMS.feeBps)) / 10_000n, source: 'estimated', quotedAt: now };
  };
  const t = now.getTime();
  const v0 = view(picked.loan, start, av.marketState, now);
  const points = [];
  for (const drop of STRESS_STEPS) {
    const path: PathPoint[] = [{ t, ratio: 1 - drop / 10_000 }];
    const out = await replay({ account: picked.account, loan: picked.loan, path, startAnchorNano: start, quote: est });
    const f = out.frames[0];
    const before = view(picked.loan, (start * BigInt(10_000 - drop)) / 10_000n, av.marketState, now);
    points.push({
      dropBps: drop, anchorNano: f.anchorNano, ltvBefore: before.ltvBps, healthBefore: before.health,
      sells: !!f.sale, sellShares: f.sale?.sellShares ?? 0n, closed: f.sale?.closed ?? false,
      ltvAfter: f.ltvBps, sharesAfter: f.sharesUnits, surplusMicro: f.sale?.surplusMicro ?? 0n, shortfallMicro: f.sale?.shortfallMicro ?? 0n,
    });
  }
  return {
    ok: true as const,
    ...j({
      hypothetical: picked.hypothetical, startAnchorNano: start,
      loan: { principalMicro: picked.loan.principalMicro, sharesUnits: picked.loan.sharesUnits, debtMicro: v0.debtMicro, ltvBps: v0.ltvBps, liqThresholdBps: picked.loan.liqThresholdBps, saleLineNano: v0.saleLineNano },
      /** Smallest fall (bp, on the 2% grid) at which a sale fires; null if none up to 60%. */
      saleAtDropBps: points.find(p => p.sells)?.dropBps ?? null,
      points,
    }),
  };
}
