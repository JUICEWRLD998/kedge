import { loadAccount, loadEvents, loadPoolMetrics, sweep, defaultDeps, type Deps } from './service';
import { view, MAX_OPEN_LOANS, type LoanView } from './engine';
import { anchorJson } from '@/lib/price/json';
import { PARAMS } from '@/lib/credit/params';
import { DEFAULT_SYMBOL, getCatalogAsset } from '@/lib/credit/catalog';
import { maxLtvBps, valueMicro } from '@/lib/credit/ltv';
import type { AnchorView } from '@/lib/price/service';

const j = (x: unknown) => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));

/**
 * Everything the app needs for one paper account in a single read:
 * multi-asset holdings, per-asset live anchors, loans, Earn Pool stats, and events.
 */
export async function buildState(accountId: string, deps: Deps = defaultDeps) {
  let s = await loadAccount(accountId);
  if (!s) return null;
  const now = deps.now();

  // Gather all distinct symbols held or pledged (+ SPYX always)
  const syms = new Set<string>([DEFAULT_SYMBOL]);
  for (const sym of Object.keys(s.account.holdings ?? {})) {
    if ((s.account.holdings?.[sym] ?? 0n) > 0n && getCatalogAsset(sym)) syms.add(sym);
  }
  for (const l of s.loans) {
    const sym = (l.symbol ?? DEFAULT_SYMBOL).toUpperCase();
    if (getCatalogAsset(sym)) syms.add(sym);
  }

  const anchorsMap: Record<string, AnchorView> = {};
  await Promise.all([...syms].map(async sym => { anchorsMap[sym] = await deps.sharedAnchor(sym); }));
  const spyxAv = anchorsMap[DEFAULT_SYMBOL];

  // Auto-sweep any open loan past its asset's liquidation threshold
  const due = s.loans.some(l => {
    if (l.status !== 'open') return false;
    const sym = (l.symbol ?? DEFAULT_SYMBOL).toUpperCase();
    const av = anchorsMap[sym];
    if (!av?.anchor.ok) return false;
    return BigInt(view(l, av.anchor.priceNano, av.marketState, now).ltvBps) >= BigInt(l.liqThresholdBps);
  });
  if (due) {
    await sweep(accountId, deps);
    s = (await loadAccount(accountId))!;
  }

  const loans: (LoanView & { openedAt: string; closedAt: string | null; aprBps: number; targetLtvBps: number })[] = s.loans.map(l => {
    const sym = (l.symbol ?? DEFAULT_SYMBOL).toUpperCase();
    const av = anchorsMap[sym] ?? spyxAv;
    const px = av.anchor.ok ? av.anchor.priceNano : 0n;
    return {
      ...view(l, px, av.marketState, now),
      openedAt: l.openedAt.toISOString(),
      closedAt: l.closedAt?.toISOString() ?? null,
      aprBps: l.aprBps,
      targetLtvBps: l.targetLtvBps,
    };
  });

  // Build rich multi-asset holdings list (free + pledged + value + borrowing power)
  const pledgedBySym = new Map<string, bigint>();
  for (const l of s.loans) {
    if (l.status === 'open' || l.status === 'liquidating') {
      const sym = (l.symbol ?? DEFAULT_SYMBOL).toUpperCase();
      pledgedBySym.set(sym, (pledgedBySym.get(sym) ?? 0n) + l.sharesUnits);
    }
  }
  const allHeldSyms = new Set<string>([
    ...Object.keys(s.account.holdings ?? {}),
    ...pledgedBySym.keys(),
  ]);
  const holdings = [...allHeldSyms].map(sym => {
    const freeUnits = s.account.holdings?.[sym] ?? 0n;
    const pledgedUnits = pledgedBySym.get(sym) ?? 0n;
    if (freeUnits <= 0n && pledgedUnits <= 0n) return null;
    const cat = getCatalogAsset(sym);
    const av = anchorsMap[sym];
    const priceNano = av?.anchor.ok ? av.anchor.priceNano : null;
    const dec = cat?.decimals ?? 8;
    const freeVal = priceNano ? valueMicro(freeUnits, priceNano, dec) : 0n;
    const pledgedVal = priceNano ? valueMicro(pledgedUnits, priceNano, dec) : 0n;
    const limitBps = cat ? maxLtvBps(spyxAv.marketState, cat.risk) : 0;
    const borrowPowerMicro = (freeVal * BigInt(limitBps)) / 10_000n;
    return {
      symbol: sym,
      name: cat?.name ?? sym,
      tierLabel: cat?.tierLabel ?? 'Buy & Hold Only',
      creditEligible: Boolean(cat && limitBps > 0),
      freeUnits,
      pledgedUnits,
      decimals: dec,
      priceNano,
      freeValueMicro: freeVal,
      pledgedValueMicro: pledgedVal,
      maxLtvBps: limitBps,
      aprBps: cat?.risk.aprBps ?? 0,
      liqLtvBps: cat?.risk.liqLtvBps ?? 0,
      borrowPowerMicro,
    };
  }).filter((x): x is NonNullable<typeof x> => x !== null);

  const [events, pool] = await Promise.all([loadEvents(accountId), loadPoolMetrics(anchorsMap)]);
  const openPledgedSpyx = pledgedBySym.get(DEFAULT_SYMBOL) ?? 0n;
  const openPrincipalMicro = s.loans.filter(l => l.status === 'open').reduce((t, l) => t + l.principalMicro, 0n);
  const ownCashMicro = s.account.cashMicro > openPrincipalMicro ? s.account.cashMicro - openPrincipalMicro : 0n;
  const anchorsJson = Object.fromEntries(Object.entries(anchorsMap).map(([k, v]) => [k, anchorJson(v)]));

  return j({
    account: {
      id: accountId.slice(0, 8),
      sharesUnits: s.account.sharesUnits,
      cashMicro: s.account.cashMicro,
      ownCashMicro,
      pledgedUnits: openPledgedSpyx,
      earnDepositedMicro: s.earnDepositedMicro,
      startUsd: s.startUsd,
    },
    holdings,
    anchors: anchorsJson,
    anchor: anchorJson(spyxAv),
    pricingPaused: !spyxAv.anchor.ok,
    limits: { maxOpenLoans: MAX_OPEN_LOANS, aprBps: PARAMS.aprBps, maxLtvOpenBps: PARAMS.maxLtvOpenBps, maxLtvClosedBps: PARAMS.maxLtvClosedBps, liqLtvBps: PARAMS.liqLtvBps, minLoanMicro: PARAMS.minLoanMicro },
    pool,
    loans,
    events,
  });
}
