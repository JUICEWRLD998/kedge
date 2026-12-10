import { PARAMS } from '@/lib/credit/params';
import { CREDIT_SYMBOLS, DEFAULT_SYMBOL, getCatalogAsset } from '@/lib/credit/catalog';
import { formatUsd, formatUsdFloor, formatUnits } from '@/lib/credit/money';
import { maxBorrowMicro, maxLtvBps } from '@/lib/credit/ltv';
import { interestMicro } from '@/lib/credit/interest';
import { loadAccount, loadPoolMetrics, defaultDeps, type Deps } from '@/lib/paper/service';
import { open, view, DECIMALS, freeSharesOf, type PriceCtx } from '@/lib/paper/engine';
import { runStress } from '@/lib/paper/whatif';

/** Every tool is read-only and returns text a person could read aloud: prices, percentages and dollars already formatted. The model quotes them. */
export type ToolCtx = { accountId: string; deps?: Deps };
type Json = Record<string, unknown>;

const pct = (bps: number) => `${bps / 100}%`;
const priceText = (nano: bigint | string) => `$${(Number(nano) / 1e9).toFixed(2)}`;
const sharesText = (u: bigint | string, sym = DEFAULT_SYMBOL, dec = DECIMALS) => `${Number(formatUnits(BigInt(u), dec)).toFixed(4)} ${sym}`;

export const TOOL_SPECS = [
  { name: 'getAnchor', description: "Today's anchored price for any supported stock (defaults to SPYX; also supports GLDX, NVDAX, AAPLX, MSFTX, AMZNX, GOOGLX, METAX, TSLAX, COINX, PLTRX, SGOVX), whether NYSE is open, sources used/skipped, and the live LTV limit.", parameters: { type: 'object', properties: { symbol: { type: 'string' } }, additionalProperties: false } },
  { name: 'previewLoan', description: "Check a loan of a dollar amount against the user's free shares of a stock (defaults to SPYX). Returns whether it is allowed, the limit right now, terms, cost per day and the sale price. Optional days adds the interest for that many days.", parameters: { type: 'object', properties: { amountUsd: { type: 'number' }, symbol: { type: 'string' }, days: { type: 'number' } }, required: ['amountUsd'], additionalProperties: false } },
  { name: 'stressLoan', description: "What happens to a loan if its collateral falls by dropPct percent (0 to 60) at Monday's open: loan-to-value, whether Kedge sells, how many shares. Pass loanId from myLoans to test an existing loan; omit it to test a hypothetical max loan.", parameters: { type: 'object', properties: { dropPct: { type: 'number' }, loanId: { type: 'string' } }, required: ['dropPct'], additionalProperties: false } },
  { name: 'myLoans', description: "The user's multi-asset portfolio: free shares across all stocks, cash, Earn Pool deposit, and each open loan with debt, loan-to-value, sale price and distance to the sale line.", parameters: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'getPoolStats', description: "Live stats for the two-sided Kedge Earn Pool: total USDC liquidity, available to borrow, utilization, live saver APY (85% of borrower interest), and stock collateral backing ratio.", parameters: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'explainRefusal', description: 'The rule behind a refusal code (R1 to R13) in plain words, with the live limits.', parameters: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'], additionalProperties: false } },
  { name: 'draftLoan', description: "Prepare a loan of amountUsd (optionally specifying symbol like NVDAX or GLDX) for the user to confirm on the Borrow screen. It never opens a loan.", parameters: { type: 'object', properties: { amountUsd: { type: 'number' }, symbol: { type: 'string' } }, required: ['amountUsd'], additionalProperties: false } },
] as const;

const RULES: Record<string, string> = {
  R1: `Pricing is paused when the asset's perp has not updated for ${PARAMS.staleSeconds} seconds. New loans and sales wait; repaying still works.`,
  R2: 'Pricing is paused when the two perp feeds (True Markets and Hyperliquid) are more than 25 bp apart. Repaying still works.',
  R3: `While NYSE is closed you can borrow up to the asset's closed-market limit (35% for SPYX/GLDX, 25% for blue-chip tech, 20% for high-beta).`,
  R4: `While NYSE is open you can borrow up to the asset's open-market limit (70% SGOVX, 50% SPYX/GLDX, 40% blue-chip tech, 30-35% high-beta).`,
  R5: `Kedge will not sell when the best sale price is more than ${pct(PARAMS.saleGuardBps)} under the anchor. It checks again in a minute.`,
  R6: "Borrowed dollars can't buy stocks in Kedge.",
  R7: 'Pledged shares are held for their loan; only a sale at the sale line can sell them.',
  R10: `The smallest loan is ${formatUsd(PARAMS.minLoanMicro)}.`,
  R11: `Pricing is paused when fresh price sources disagree by more than ${PARAMS.sourceSpreadBps} bp.`,
  R12: 'New loans pause if the two-sided Earn Pool has less available USDC than requested. Savers can deposit USDC in Earn.',
  R13: `Buy Price Guard pauses stock buys when the venue quote is more than ${pct(PARAMS.saleGuardBps)} above the live perp-anchored fair price.`,
};

const num = (x: unknown, lo: number, hi: number) => { const n = Number(x); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };

export async function runTool(name: string, args: Json, ctx: ToolCtx): Promise<Json> {
  const deps = ctx.deps ?? defaultDeps;
  const sym = typeof args.symbol === 'string' && args.symbol.trim() ? args.symbol.trim().toUpperCase() : DEFAULT_SYMBOL;
  const asset = getCatalogAsset(sym);
  const now = deps.now();

  if (name === 'explainRefusal') {
    const code = String(args.code ?? '').toUpperCase();
    return RULES[code] ? { code, rule: RULES[code] } : { code, rule: 'No such refusal code.', known: Object.keys(RULES) };
  }

  if (name === 'getPoolStats') {
    const p = await loadPoolMetrics();
    return {
      poolTvl: formatUsd(p.totalLiquidityMicro),
      availableToBorrow: formatUsdFloor(p.availableMicro),
      activeLoansFunded: formatUsd(p.totalBorrowedMicro),
      utilization: pct(p.utilizationBps),
      liveSaverApy: pct(p.liveSaverApyBps),
      projectedApyAt65PctUtil: pct(p.targetSaverApyBps),
      weightedBorrowApr: pct(p.weightedBorrowAprBps),
      collateralBacking: p.backingRatioBps > 0 ? pct(p.backingRatioBps) : '100% cash',
    };
  }

  if (name === 'getAnchor') {
    if (!asset) return { error: `${sym} is not in the credit catalog.`, supported: CREDIT_SYMBOLS };
    const av = await deps.sharedAnchor(sym);
    const state = av.marketState;
    return av.anchor.ok
      ? {
          symbol: sym,
          pricing: 'live',
          ...(sym === DEFAULT_SYMBOL ? { spyxPrice: priceText(av.anchor.priceNano) } : {}),
          price: priceText(av.anchor.priceNano),
          nyse: state,
          tier: asset.tierLabel,
          method: av.anchor.method,
          usedSources: av.anchor.used,
          skippedSources: av.anchor.skipped,
          limitNow: pct(maxLtvBps(state, asset.risk)),
          apr: pct(asset.risk.aprBps),
        }
      : { symbol: sym, pricing: 'paused', code: av.anchor.code, reason: av.anchor.detail, note: 'New loans and sales are paused. Repaying still works.' };
  }

  const s = await loadAccount(ctx.accountId);
  if (!s) return { error: 'No paper account.' };

  if (name === 'myLoans') {
    const av = await deps.sharedAnchor(DEFAULT_SYMBOL);
    const anchorNano = av.anchor.ok ? av.anchor.priceNano : null;
    const state = av.marketState;
    const loans = await Promise.all(s.loans.filter(l => l.status === 'open').map(async l => {
      const lSym = (l.symbol ?? DEFAULT_SYMBOL).toUpperCase();
      const lAv = lSym === DEFAULT_SYMBOL ? av : await deps.sharedAnchor(lSym);
      const lPx = lAv.anchor.ok ? lAv.anchor.priceNano : 0n;
      const v = view(l, lPx, lAv.marketState, now);
      return {
        id: l.id, symbol: lSym, debt: formatUsd(v.debtMicro), shares: sharesText(l.sharesUnits, lSym), ltv: pct(v.ltvBps), health: v.health,
        salePrice: v.saleLineNano ? priceText(v.saleLineNano) : null,
        pointsFromSaleLine: pct(Math.max(0, l.liqThresholdBps - v.ltvBps)), borrowedAt: formatUsd(l.principalMicro),
      };
    }));
    const holdings = Object.entries(s.account.holdings ?? {})
      .filter(([, u]) => u > 0n)
      .map(([k, u]) => sharesText(u, k));
    return {
      freeShares: sharesText(s.account.sharesUnits),
      holdings,
      cash: formatUsd(s.account.cashMicro),
      earnDeposit: formatUsd(s.earnDepositedMicro),
      openLoans: loans.length,
      loans,
      spyxPrice: anchorNano ? priceText(anchorNano) : 'paused',
    };
  }

  if (name === 'previewLoan' || name === 'draftLoan') {
    if (!asset) return { allowed: false, reason: `${sym} is Buy & Hold only.`, supported: CREDIT_SYMBOLS };
    const amount = num(args.amountUsd, 0, 1e9);
    if (amount === null || amount <= 0) return { allowed: false, reason: 'Say how many dollars.' };
    const av = await deps.sharedAnchor(sym);
    const state = av.marketState;
    const anchorNano = av.anchor.ok ? av.anchor.priceNano : null;
    if (!av.anchor.ok || anchorNano === null) return { allowed: false, reason: av.anchor.ok ? '' : av.anchor.detail, note: 'Pricing is paused.' };
    const price: PriceCtx = { anchor: av.anchor, state };
    const principal = BigInt(Math.round(amount * 100)) * 10_000n;
    const free = freeSharesOf(s.account, sym);
    const value = (free * anchorNano) / 10n ** BigInt(asset.decimals + 3);
    const max = maxBorrowMicro(value, state, asset.risk);
    const r = open({ account: s.account, openLoans: s.loans.filter(l => l.status === 'open').length, principalMicro: principal, sharesUnits: free, price, now, id: 'preview', symbol: sym, risk: asset.risk });
    const base = {
      symbol: sym,
      askedFor: formatUsd(principal),
      mostYouCanBorrowNow: formatUsdFloor(max),
      limitNow: `${pct(maxLtvBps(state, asset.risk))} (NYSE ${state})`,
      ...(sym === DEFAULT_SYMBOL ? { spyxPrice: priceText(anchorNano) } : {}),
      assetPrice: priceText(anchorNano),
    };
    if (!r.ok) return { allowed: false, code: r.code, reason: r.message, ...base };
    const v = view(r.loan, anchorNano, state, now);
    const day = interestMicro(principal, 86_400, asset.risk.aprBps);
    const days = num(args.days, 0, 365);
    return {
      allowed: true, ...base, shares: sharesText(r.loan.sharesUnits, sym, asset.decimals), ltv: pct(v.ltvBps), apr: pct(r.loan.aprBps),
      interestPerDay: formatUsd(day, 4), ...(days ? { days, interestForDays: formatUsd(interestMicro(principal, Math.round(days * 86_400), asset.risk.aprBps), 4) } : {}),
      salePrice: v.saleLineNano ? priceText(v.saleLineNano) : null, saleLine: pct(r.loan.liqThresholdBps),
      ...(name === 'draftLoan' ? { draft: { amountUsd: Math.round(amount * 100) / 100, symbol: sym }, next: 'The user confirms on the Borrow screen. Nothing is borrowed yet.' } : {}),
    };
  }

  if (name === 'stressLoan') {
    const drop = num(args.dropPct, 0, 60);
    if (drop === null) return { error: 'Give a fall between 0 and 60 percent.' };
    const r = await runStress({ accountId: ctx.accountId, loanId: typeof args.loanId === 'string' ? args.loanId : undefined }, deps);
    if (!r.ok) return { error: r.message };
    const lSym = r.symbol ?? DEFAULT_SYMBOL;
    const step = Math.round(drop / 2);
    const p = r.points[step];
    return {
      symbol: lSym,
      fall: `${step * 2}%`, ...(step * 2 !== drop ? { note: `Tested on a ${step * 2}% step.` } : {}), spyxPriceAfter: priceText(p.anchorNano),
      priceAfter: priceText(p.anchorNano),
      ltvBeforeAnySale: pct(p.ltvBefore), health: p.healthBefore, kedgeSells: p.sells,
      ...(p.sells ? { sharesSold: sharesText(p.sellShares, lSym), ltvAfterSale: pct(p.ltvAfter), sharesKept: sharesText(p.sharesAfter, lSym), loanClosed: p.closed } : {}),
      firstSaleAtFall: r.saleAtDropBps != null ? `${r.saleAtDropBps / 100}%` : 'none up to 60%',
      testedLoan: r.hypothetical ? 'the biggest loan your free shares allow' : 'your loan', saleNote: 'A sale is priced 0.75% under the anchor (estimated).',
    };
  }
  return { error: `Unknown tool ${name}.` };
}
