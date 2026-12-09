import { loadAccount, loadEvents, sweep, defaultDeps, type Deps } from './service';
import { view, MAX_OPEN_LOANS, type LoanView } from './engine';
import { anchorJson } from '@/lib/price/json';
import { PARAMS } from '@/lib/credit/params';

const j = (x: unknown) => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));

/**
 * Everything the app needs for one paper account in a single read. If any open loan is past its threshold on the shared anchor,
 * the sale runs first (same rules as live), so a loan can never sit past its line just because nobody was looking.
 */
export async function buildState(accountId: string, deps: Deps = defaultDeps) {
  let s = await loadAccount(accountId);
  if (!s) return null;
  const av = await deps.sharedAnchor();
  const now = deps.now();
  if (av.anchor.ok) {
    const due = s.loans.some(l => l.status === 'open' && BigInt(view(l, av.anchor.ok ? av.anchor.priceNano : 0n, av.marketState, now).ltvBps) >= BigInt(l.liqThresholdBps));
    if (due) { await sweep(accountId, deps); s = (await loadAccount(accountId))!; }
  }
  const anchorNano = av.anchor.ok ? av.anchor.priceNano : null;
  const loans: (LoanView & { openedAt: string; closedAt: string | null; aprBps: number; targetLtvBps: number })[] = s.loans.map(l => ({
    ...(anchorNano !== null ? view(l, anchorNano, av.marketState, now) : view(l, 0n, av.marketState, now)),
    openedAt: l.openedAt.toISOString(), closedAt: l.closedAt?.toISOString() ?? null, aprBps: l.aprBps, targetLtvBps: l.targetLtvBps,
  }));
  const events = await loadEvents(accountId);
  const openPledged = s.loans.filter(l => l.status === 'open').reduce((t, l) => t + l.sharesUnits, 0n);
  return j({
    account: { id: accountId.slice(0, 8), sharesUnits: s.account.sharesUnits, cashMicro: s.account.cashMicro, pledgedUnits: openPledged, startUsd: s.startUsd },
    anchor: anchorJson(av),
    pricingPaused: !av.anchor.ok,
    limits: { maxOpenLoans: MAX_OPEN_LOANS, aprBps: PARAMS.aprBps, maxLtvOpenBps: PARAMS.maxLtvOpenBps, maxLtvClosedBps: PARAMS.maxLtvClosedBps, liqLtvBps: PARAMS.liqLtvBps, minLoanMicro: PARAMS.minLoanMicro },
    loans, events,
  });
}
