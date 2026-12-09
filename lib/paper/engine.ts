import { PARAMS } from '@/lib/credit/params';
import { interestMicro } from '@/lib/credit/interest';
import { valueMicro, ltvBps, maxBorrowMicro, maxLtvBps, health, type MarketState, type Health } from '@/lib/credit/ltv';
import { checkOrigination } from '@/lib/credit/origination';
import { anchorRefusal, refusals, type Refusal } from '@/lib/credit/refusals';
import { planSale, guardOk } from '@/lib/credit/liquidation';
import { transition, type LoanStatus } from '@/lib/credit/state';
import type { Anchor } from '@/lib/credit/anchor';

/**
 * The paper engine: pure functions, no database, no network. It calls the same lib/credit rules as the live loans
 * (checkOrigination, planSale, guardOk, interestMicro, the state machine). A test asserts that.
 */
export const DECIMALS = 8;
export const MAX_OPEN_LOANS = 5;
export const VENUE_MIN_MICRO = PARAMS.minLoanMicro;

export type Account = { id: string; sharesUnits: bigint; cashMicro: bigint };
export type Loan = {
  id: string; accountId: string; status: LoanStatus;
  sharesUnits: bigint; principalMicro: bigint; accruedMicro: bigint; accrualAt: Date;
  aprBps: number; liqThresholdBps: number; targetLtvBps: number;
  maxLtvBpsAtOpen: number; anchorNanoAtOpen: bigint; marketStateAtOpen: MarketState;
  openedAt: Date; closedAt: Date | null;
};
export type PriceCtx = { anchor: Anchor; state: MarketState };
export type Bad = { ok: false; code: 'BAD'; message: string };
const bad = (message: string): Bad => ({ ok: false, code: 'BAD', message });
export type Fail = Refusal | Bad;

export type Event = { kind: 'borrow' | 'repay' | 'add_collateral' | 'sale' | 'release'; amountMicro?: bigint; sharesUnits?: bigint; anchorNano?: bigint; detail?: Record<string, unknown> };

const secs = (from: Date, to: Date) => Math.max(0, Math.floor((to.getTime() - from.getTime()) / 1000));

/** What the borrower owes at `now`: interest accrues on the outstanding principal, per second, rounded up per segment. */
export function owed(l: Pick<Loan, 'principalMicro' | 'accruedMicro' | 'accrualAt' | 'aprBps' | 'closedAt'>, now: Date) {
  const end = l.closedAt ?? now;
  const interest = l.accruedMicro + interestMicro(l.principalMicro, secs(l.accrualAt, end), l.aprBps);
  return { principalMicro: l.principalMicro, interestMicro: interest, totalMicro: l.principalMicro + interest };
}

export type LoanView = {
  id: string; status: LoanStatus; sharesUnits: bigint; principalMicro: bigint; interestMicro: bigint; debtMicro: bigint; valueMicro: bigint;
  ltvBps: number; health: Health; maxLtvBps: number; liqThresholdBps: number; maxBorrowMicro: bigint;
  /** Anchor price at which the loan becomes liquidatable. Null when it cannot be computed. */
  saleLineNano: bigint | null;
};

export function view(l: Loan, anchorNano: bigint, state: MarketState, now: Date): LoanView {
  const o = owed(l, now);
  const value = valueMicro(l.sharesUnits, anchorNano, DECIMALS);
  const ltv = ltvBps(o.totalMicro, value);
  // value*liq/10000 = debt  =>  anchor_sale = debt * 10000 * 10^(dec+3) / (liq * shares). Rounded up: the first price that sells.
  const saleLine = l.sharesUnits > 0n
    ? (o.totalMicro * 10_000n * 10n ** BigInt(DECIMALS + 3) + BigInt(l.liqThresholdBps) * l.sharesUnits - 1n) / (BigInt(l.liqThresholdBps) * l.sharesUnits)
    : null;
  return {
    id: l.id, status: l.status, sharesUnits: l.sharesUnits, principalMicro: o.principalMicro, interestMicro: o.interestMicro, debtMicro: o.totalMicro,
    valueMicro: value, ltvBps: Number(ltv), health: health(ltv, state, l.liqThresholdBps), maxLtvBps: maxLtvBps(state), liqThresholdBps: l.liqThresholdBps,
    maxBorrowMicro: maxBorrowMicro(value, state), saleLineNano: saleLine,
  };
}

export type OpenArgs = { account: Account; openLoans: number; principalMicro: bigint; sharesUnits: bigint; price: PriceCtx; now: Date; id: string };
export type Opened = { ok: true; account: Account; loan: Loan; event: Event };

/** Same origination checks as a live loan (anchor, minimum, state-dependent limit). A paper book never runs dry, so the book check is satisfied. */
export function open(a: OpenArgs): Opened | Fail {
  if (a.account.sharesUnits <= 0n) return bad('All your shares are already pledged. Repay a loan to free some.');
  if (a.sharesUnits <= 0n) return bad('Choose how many shares to pledge.');
  if (a.sharesUnits > a.account.sharesUnits) return bad('You do not have that many unpledged shares.');
  if (a.openLoans >= MAX_OPEN_LOANS) return bad(`A paper account can have ${MAX_OPEN_LOANS} open loans at most.`);
  const anchorNano = a.price.anchor.ok ? a.price.anchor.priceNano : 0n;
  const value = valueMicro(a.sharesUnits, anchorNano, DECIMALS);
  const check = checkOrigination({ anchor: a.price.anchor, state: a.price.state, valueMicro: value, principalMicro: a.principalMicro, live: false, allowlisted: false, bookAvailableMicro: a.principalMicro });
  if (!check.ok) return check;
  const loan: Loan = {
    id: a.id, accountId: a.account.id, status: transition(transition('draft', 'pledged'), 'open'),
    sharesUnits: a.sharesUnits, principalMicro: a.principalMicro, accruedMicro: 0n, accrualAt: a.now,
    aprBps: PARAMS.aprBps, liqThresholdBps: PARAMS.liqLtvBps, targetLtvBps: PARAMS.targetLtvBps,
    maxLtvBpsAtOpen: maxLtvBps(a.price.state), anchorNanoAtOpen: anchorNano, marketStateAtOpen: a.price.state, openedAt: a.now, closedAt: null,
  };
  return {
    ok: true, loan,
    account: { ...a.account, sharesUnits: a.account.sharesUnits - a.sharesUnits, cashMicro: a.account.cashMicro + a.principalMicro },
    event: { kind: 'borrow', amountMicro: a.principalMicro, sharesUnits: a.sharesUnits, anchorNano, detail: { marketState: a.price.state } },
  };
}

export type Changed = { ok: true; account: Account; loan: Loan; events: Event[] };

/** Repay interest first, then principal. `all` pays exactly what is owed now. Repaying never needs a price, so it works when pricing is paused. */
export function repay(a: { account: Account; loan: Loan; amountMicro: bigint; all?: boolean; now: Date }): Changed | Fail {
  if (a.loan.status !== 'open') return bad(`This loan is ${a.loan.status}.`);
  const o = owed(a.loan, a.now);
  const pay = a.all ? o.totalMicro : a.amountMicro;
  if (pay <= 0n) return bad('Enter an amount to repay.');
  if (pay > o.totalMicro) return bad('That is more than you owe. Use repay all.');
  if (pay > a.account.cashMicro) return bad('Not enough paper cash for that.');
  const toInterest = pay < o.interestMicro ? pay : o.interestMicro;
  const toPrincipal = pay - toInterest;
  const principal = a.loan.principalMicro - toPrincipal;
  const loan: Loan = { ...a.loan, principalMicro: principal, accruedMicro: o.interestMicro - toInterest, accrualAt: a.now };
  const account: Account = { ...a.account, cashMicro: a.account.cashMicro - pay };
  const events: Event[] = [{ kind: 'repay', amountMicro: pay, detail: { interestMicro: toInterest, principalMicro: toPrincipal } }];
  if (principal === 0n && loan.accruedMicro === 0n) {
    transition('open', 'repaid'); transition('repaid', 'closed');
    events.push({ kind: 'release', sharesUnits: loan.sharesUnits });
    return { ok: true, account: { ...account, sharesUnits: account.sharesUnits + loan.sharesUnits }, loan: { ...loan, status: 'closed', sharesUnits: 0n, closedAt: a.now }, events };
  }
  return { ok: true, account, loan, events };
}

/** Pledge more shares to an open loan. Lowers LTV; no price needed. */
export function addCollateral(a: { account: Account; loan: Loan; sharesUnits: bigint }): Changed | Fail {
  if (a.loan.status !== 'open') return bad(`This loan is ${a.loan.status}.`);
  if (a.sharesUnits <= 0n) return bad('Choose how many shares to add.');
  if (a.sharesUnits > a.account.sharesUnits) return bad('You do not have that many unpledged shares.');
  return {
    ok: true,
    account: { ...a.account, sharesUnits: a.account.sharesUnits - a.sharesUnits },
    loan: { ...a.loan, sharesUnits: a.loan.sharesUnits + a.sharesUnits },
    events: [{ kind: 'add_collateral', sharesUnits: a.sharesUnits }],
  };
}

export type SalePlan = { kind: 'none' } | { kind: 'paused'; refusal: Refusal } | { kind: 'partial' | 'full'; sellShares: bigint };

/** Does this loan sell now, and how much? Same planSale as the live engine. */
export function planLiquidation(l: Loan, price: PriceCtx, now: Date): SalePlan {
  if (!price.anchor.ok) return { kind: 'paused', refusal: anchorRefusal(price.anchor) };
  const v = view(l, price.anchor.priceNano, price.state, now);
  if (l.status !== 'open' || BigInt(v.ltvBps) < BigInt(l.liqThresholdBps)) return { kind: 'none' };
  const p = planSale({ debt: v.debtMicro, value: v.valueMicro, shares: l.sharesUnits, venueMinMicro: VENUE_MIN_MICRO, targetBps: l.targetLtvBps });
  if (p.kind === 'none') return { kind: 'none' };
  return p.kind === 'full' ? { kind: 'full', sellShares: l.sharesUnits } : { kind: 'partial', sellShares: p.sellShares };
}

export type SaleQuote = { priceNano: bigint; feeMicro: bigint; source: 'gateway-quote' | 'estimated'; quotedAt: Date; raw?: unknown };

/** Guard on the execution price, then apply the sale. Proceeds pay interest first, then principal; a full close returns surplus cash and nothing else. */
export function applySale(a: { account: Account; loan: Loan; plan: { kind: 'partial' | 'full'; sellShares: bigint }; quote: SaleQuote; anchorNano: bigint; now: Date }): Changed | Fail {
  const g = guardOk(a.quote.priceNano, a.anchorNano);
  if (!g.ok) return refusals.fireSale(String(a.plan.sellShares), g.underBps);
  const gross = (a.plan.sellShares * a.quote.priceNano) / 10n ** BigInt(DECIMALS + 3);
  const proceeds = gross > a.quote.feeMicro ? gross - a.quote.feeMicro : 0n;
  const o = owed(a.loan, a.now);
  const pay = proceeds < o.totalMicro ? proceeds : o.totalMicro;
  const toInterest = pay < o.interestMicro ? pay : o.interestMicro;
  const principal = a.loan.principalMicro - (pay - toInterest);
  const remaining = a.loan.sharesUnits - a.plan.sellShares;
  const surplus = proceeds - pay;
  const ev: Event = { kind: 'sale', sharesUnits: a.plan.sellShares, amountMicro: proceeds, anchorNano: a.anchorNano,
    detail: { executionPriceNano: a.quote.priceNano.toString(), feeMicro: a.quote.feeMicro.toString(), source: a.quote.source, quotedAt: a.quote.quotedAt.toISOString(), paidToDebtMicro: pay.toString(), surplusMicro: surplus.toString(), shortfallMicro: (o.totalMicro - pay).toString(), raw: a.quote.raw ?? null } };
  const base: Loan = { ...a.loan, principalMicro: principal, accruedMicro: o.interestMicro - toInterest, accrualAt: a.now, sharesUnits: remaining };
  if (a.plan.kind === 'full' || remaining === 0n || (principal === 0n && base.accruedMicro === 0n)) {
    // Full close. Any shares left and any surplus go back to the account; a shortfall (sale below debt) is recorded on the event.
    transition('open', 'liquidating'); transition('liquidating', 'liquidated');
    return {
      ok: true,
      account: { ...a.account, cashMicro: a.account.cashMicro + surplus, sharesUnits: a.account.sharesUnits + remaining },
      loan: { ...base, status: 'liquidated', sharesUnits: 0n, closedAt: a.now },
      events: [ev, ...(remaining > 0n ? [{ kind: 'release' as const, sharesUnits: remaining }] : [])],
    };
  }
  transition('open', 'liquidating'); transition('liquidating', 'open');
  return { ok: true, account: a.account, loan: base, events: [ev] };
}

/** Paper SPYX for a starting dollar amount at the live anchor. Rounds down. */
export const startingShares = (usd: number, anchorNano: bigint) => (BigInt(usd) * 1_000_000n * 10n ** BigInt(DECIMALS + 3)) / anchorNano;
export const START_CHOICES = [1_000, 5_000, 25_000] as const;
/** Paper USDC every account starts with, so interest can be paid: 2% of the starting amount. Borrowed cash alone can never repay principal plus interest. */
export const startingCashMicro = (usd: number) => BigInt(usd) * 20_000n;
