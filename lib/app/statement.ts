import type { PaperEvent } from './types';

const NL = String.fromCharCode(10);
const big = (s: string | null | undefined) => (s ? BigInt(s) : 0n);

/** Decimal text of an integer with `dp` implied decimals, exact (no floating point). */
export function dec(v: bigint, dp: number): string {
  const neg = v < 0n; const a = neg ? -v : v;
  const s = a.toString().padStart(dp + 1, '0');
  return (neg ? '-' : '') + s.slice(0, s.length - dp) + '.' + s.slice(s.length - dp);
}

export const monthOf = (iso: string) => iso.slice(0, 7);
export const monthsWithActivity = (events: PaperEvent[]) => [...new Set(events.map(e => monthOf(e.createdAt)))].sort().reverse();

export type MonthSummary = {
  month: string; events: number; borrowedMicro: bigint; borrows: number; repaidMicro: bigint; interestMicro: bigint; principalRepaidMicro: bigint;
  repayments: number; sales: number; soldUnits: bigint; saleProceedsMicro: bigint; refusals: number;
};
export function summarize(events: PaperEvent[], month: string): MonthSummary {
  const m: MonthSummary = { month, events: 0, borrowedMicro: 0n, borrows: 0, repaidMicro: 0n, interestMicro: 0n, principalRepaidMicro: 0n, repayments: 0, sales: 0, soldUnits: 0n, saleProceedsMicro: 0n, refusals: 0 };
  for (const e of events) {
    if (monthOf(e.createdAt) !== month) continue;
    m.events++;
    if (e.kind === 'borrow') { m.borrows++; m.borrowedMicro += big(e.amountMicro); }
    if (e.kind === 'repay') { m.repayments++; m.repaidMicro += big(e.amountMicro); m.interestMicro += big(e.detail?.interestMicro); m.principalRepaidMicro += big(e.detail?.principalMicro); }
    if (e.kind === 'sale') { m.sales++; m.soldUnits += big(e.sharesUnits); m.saleProceedsMicro += big(e.amountMicro); }
    if (e.kind === 'refused') m.refusals++;
  }
  return m;
}

const q = (v: string) => {
  // Cells that start with = + - @ can run as formulas in a spreadsheet, so text cells get a leading quote mark.
  const safe = /^[=+@-]/.test(v) ? "'" + v : v;
  return /[",]/.test(safe) || safe.includes(NL) ? '"' + safe.split('"').join('""') + '"' : safe;
};

export const CSV_HEADER = 'time_utc,event,loan_id,amount_usd,shares_spyx,spyx_price_usd,detail';

/** Every event, oldest first, amounts as exact decimals. */
export function toCsv(events: PaperEvent[]): string {
  const rows = [...events].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).map(e => {
    const d = e.detail ?? {};
    let detail = '';
    if (e.kind === 'repay') detail = 'interest ' + dec(big(d.interestMicro), 6) + '; principal ' + dec(big(d.principalMicro), 6);
    else if (e.kind === 'sale') detail = 'sold at ' + dec(big(d.executionPriceNano), 9) + ' (' + (d.source === 'gateway-quote' ? 'live quote' : 'estimate') + ')';
    else if (e.kind === 'refused') detail = String(d.code ?? '') + ' ' + String(d.message ?? '');
    else if (e.kind === 'account_open') detail = 'start ' + String(d.startUsd ?? '') + ' USD of SPYX';
    return [
      e.createdAt, e.kind, e.loanId ?? '',
      e.amountMicro != null ? dec(big(e.amountMicro), 6) : '',
      e.sharesUnits != null ? dec(big(e.sharesUnits), 8) : '',
      e.anchorNano != null ? dec(big(e.anchorNano), 9) : '',
      q(detail.trim()),
    ].join(',');
  });
  return [CSV_HEADER, ...rows].join(NL) + NL;
}
