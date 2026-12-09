import { PARAMS } from '@/lib/credit/params';
import { formatUsd, formatUsdFloor, formatUnits } from '@/lib/credit/money';
import { maxBorrowMicro, maxLtvBps } from '@/lib/credit/ltv';
import { interestMicro } from '@/lib/credit/interest';
import { loadAccount, defaultDeps, type Deps } from '@/lib/paper/service';
import { open, view, DECIMALS, type PriceCtx } from '@/lib/paper/engine';
import { runStress } from '@/lib/paper/whatif';

/** Every tool is read-only and returns text a person could read aloud: prices, percentages and dollars already formatted. The model quotes them. */
export type ToolCtx = { accountId: string; deps?: Deps };
type Json = Record<string, unknown>;

const pct = (bps: number) => `${bps / 100}%`;
const priceText = (nano: bigint | string) => `$${(Number(nano) / 1e9).toFixed(2)}`;
const sharesText = (u: bigint | string) => `${Number(formatUnits(BigInt(u), DECIMALS)).toFixed(4)} SPYX`;

export const TOOL_SPECS = [
  { name: 'getAnchor', description: "Today's SPYX price used for lending, whether NYSE is open, which price sources were used or skipped and why, and whether lending is paused (with the reason).", parameters: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'previewLoan', description: "Check a loan of a dollar amount against the user's free shares. Returns whether it is allowed, the limit right now, terms, cost per day and the sale price. Optional days adds the interest for that many days.", parameters: { type: 'object', properties: { amountUsd: { type: 'number' }, days: { type: 'number' } }, required: ['amountUsd'], additionalProperties: false } },
  { name: 'stressLoan', description: "What happens to a loan if SPYX falls by dropPct percent (0 to 60) at Monday's open: loan-to-value, whether Kedge sells, how many shares. Pass loanId from myLoans to test an existing loan; omit it to test the biggest loan the user's free shares allow.", parameters: { type: 'object', properties: { dropPct: { type: 'number' }, loanId: { type: 'string' } }, required: ['dropPct'], additionalProperties: false } },
  { name: 'myLoans', description: "The user's paper account: shares, cash, and each open loan with debt, loan-to-value, sale price and distance to the sale line.", parameters: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'explainRefusal', description: 'The rule behind a refusal code (R1 to R11) in plain words, with the live limits.', parameters: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'], additionalProperties: false } },
  { name: 'draftLoan', description: "Prepare a loan of amountUsd for the user to confirm on the Borrow screen. It never opens a loan. Use when the user says they want to borrow.", parameters: { type: 'object', properties: { amountUsd: { type: 'number' } }, required: ['amountUsd'], additionalProperties: false } },
] as const;

const RULES: Record<string, string> = {
  R1: `Pricing is paused when the S&P perp has not updated for ${PARAMS.staleSeconds} seconds. New loans and sales wait; repaying still works.`,
  R2: 'Pricing is paused when the two S&P perp feeds are more than 25 bp apart. Repaying still works.',
  R3: `While NYSE is closed you can borrow up to ${pct(PARAMS.maxLtvClosedBps)} of your shares' value.`,
  R4: `While NYSE is open you can borrow up to ${pct(PARAMS.maxLtvOpenBps)} of your shares' value.`,
  R5: `Kedge will not sell when the best sale price is more than ${pct(PARAMS.saleGuardBps)} under the anchor. It checks again in a minute.`,
  R6: "Borrowed dollars can't buy stocks in Kedge.",
  R7: 'Pledged shares are held for their loan; only a sale at the sale line can sell them.',
  R10: `The smallest loan is ${formatUsd(PARAMS.minLoanMicro)}.`,
  R11: `Pricing is paused when fresh price sources disagree by more than ${PARAMS.sourceSpreadBps} bp.`,
};

const num = (x: unknown, lo: number, hi: number) => { const n = Number(x); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };

export async function runTool(name: string, args: Json, ctx: ToolCtx): Promise<Json> {
  const deps = ctx.deps ?? defaultDeps;
  const av = await deps.sharedAnchor();
  const now = deps.now();
  const anchorNano = av.anchor.ok ? av.anchor.priceNano : null;
  const state = av.marketState;

  if (name === 'getAnchor') {
    return av.anchor.ok
      ? { pricing: 'live', spyxPrice: priceText(av.anchor.priceNano), nyse: state, method: av.anchor.method, usedSources: av.anchor.used, skippedSources: av.anchor.skipped, limitNow: pct(maxLtvBps(state)) }
      : { pricing: 'paused', code: av.anchor.code, reason: av.anchor.detail, note: 'New loans and sales are paused. Repaying still works.' };
  }
  if (name === 'explainRefusal') {
    const code = String(args.code ?? '').toUpperCase();
    return RULES[code] ? { code, rule: RULES[code] } : { code, rule: 'No such refusal code.', known: Object.keys(RULES) };
  }
  const s = await loadAccount(ctx.accountId);
  if (!s) return { error: 'No paper account.' };

  if (name === 'myLoans') {
    const loans = s.loans.filter(l => l.status === 'open').map(l => {
      const v = view(l, anchorNano ?? 0n, state, now);
      return {
        id: l.id, debt: formatUsd(v.debtMicro), shares: sharesText(l.sharesUnits), ltv: pct(v.ltvBps), health: v.health,
        salePrice: v.saleLineNano ? priceText(v.saleLineNano) : null,
        pointsFromSaleLine: pct(Math.max(0, l.liqThresholdBps - v.ltvBps)), borrowedAt: formatUsd(l.principalMicro),
      };
    });
    return { freeShares: sharesText(s.account.sharesUnits), cash: formatUsd(s.account.cashMicro), openLoans: loans.length, loans, spyxPrice: anchorNano ? priceText(anchorNano) : 'paused' };
  }

  if (name === 'previewLoan' || name === 'draftLoan') {
    const amount = num(args.amountUsd, 0, 1e9);
    if (amount === null || amount <= 0) return { allowed: false, reason: 'Say how many dollars.' };
    if (!av.anchor.ok || anchorNano === null) return { allowed: false, reason: av.anchor.ok ? '' : av.anchor.detail, note: 'Pricing is paused.' };
    const price: PriceCtx = { anchor: av.anchor, state };
    const principal = BigInt(Math.round(amount * 100)) * 10_000n;
    const value = (s.account.sharesUnits * anchorNano) / 10n ** BigInt(DECIMALS + 3);
    const max = maxBorrowMicro(value, state);
    const r = open({ account: s.account, openLoans: s.loans.filter(l => l.status === 'open').length, principalMicro: principal, sharesUnits: s.account.sharesUnits, price, now, id: 'preview' });
    const base = { askedFor: formatUsd(principal), mostYouCanBorrowNow: formatUsdFloor(max), limitNow: `${pct(maxLtvBps(state))} (NYSE ${state})`, spyxPrice: priceText(anchorNano) };
    if (!r.ok) return { allowed: false, code: r.code, reason: r.message, ...base };
    const v = view(r.loan, anchorNano, state, now);
    const day = interestMicro(principal, 86_400);
    const days = num(args.days, 0, 365);
    return {
      allowed: true, ...base, shares: sharesText(r.loan.sharesUnits), ltv: pct(v.ltvBps), apr: pct(r.loan.aprBps),
      interestPerDay: formatUsd(day, 4), ...(days ? { days, interestForDays: formatUsd(interestMicro(principal, Math.round(days * 86_400)), 4) } : {}),
      salePrice: v.saleLineNano ? priceText(v.saleLineNano) : null, saleLine: pct(r.loan.liqThresholdBps),
      ...(name === 'draftLoan' ? { draft: { amountUsd: Math.round(amount * 100) / 100 }, next: 'The user confirms on the Borrow screen. Nothing is borrowed yet.' } : {}),
    };
  }

  if (name === 'stressLoan') {
    const drop = num(args.dropPct, 0, 60);
    if (drop === null) return { error: 'Give a fall between 0 and 60 percent.' };
    const r = await runStress({ accountId: ctx.accountId, loanId: typeof args.loanId === 'string' ? args.loanId : undefined }, deps);
    if (!r.ok) return { error: r.message };
    const step = Math.round(drop / 2);
    const p = r.points[step];
    return {
      fall: `${step * 2}%`, ...(step * 2 !== drop ? { note: `Tested on a ${step * 2}% step.` } : {}), spyxPriceAfter: priceText(p.anchorNano),
      ltvBeforeAnySale: pct(p.ltvBefore), health: p.healthBefore, kedgeSells: p.sells,
      ...(p.sells ? { sharesSold: sharesText(p.sellShares), ltvAfterSale: pct(p.ltvAfter), sharesKept: sharesText(p.sharesAfter), loanClosed: p.closed } : {}),
      firstSaleAtFall: r.saleAtDropBps != null ? `${r.saleAtDropBps / 100}%` : 'none up to 60%',
      testedLoan: r.hypothetical ? 'the biggest loan your free shares allow' : 'your loan', saleNote: 'A sale is priced 0.75% under the anchor (estimated).',
    };
  }
  return { error: `Unknown tool ${name}.` };
}
