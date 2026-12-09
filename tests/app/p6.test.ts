import { describe, it, expect } from 'vitest';
import { buildNotices, weekKey } from '@/lib/app/notices';
import { dec, summarize, toCsv, monthsWithActivity, CSV_HEADER } from '@/lib/app/statement';
import type { PaperEvent, PaperLoan, PaperState } from '@/lib/app/types';

const NOW = Date.parse('2026-12-09T12:00:00Z');
const loan = (o: Partial<PaperLoan> = {}): PaperLoan => ({
  id: 'l1', status: 'open', sharesUnits: '694000000', principalMicro: '1750000000', interestMicro: '0', debtMicro: '1750000000', valueMicro: '5000000000',
  ltvBps: 3500, health: 'healthy', maxLtvBps: 3500, liqThresholdBps: 7000, maxBorrowMicro: '1750000000', saleLineNano: '360000000000',
  openedAt: '2026-12-08T00:00:00Z', closedAt: null, aprBps: 900, targetLtvBps: 5000, ...o,
});
const ev = (o: Partial<PaperEvent>): PaperEvent => ({ id: 'e', loanId: null, kind: 'borrow', amountMicro: null, sharesUnits: null, anchorNano: null, detail: null, createdAt: '2026-12-08T10:00:00Z', ...o });
const state = (loans: PaperLoan[], events: PaperEvent[]) => ({ loans, events, limits: { aprBps: 900 } }) as unknown as PaperState;

describe('notifications', () => {
  it('a healthy loan gives only the weekly interest line, with exact figures from the loan', () => {
    const n = buildNotices(state([loan()], []), NOW);
    expect(n.map(x => x.id)).toEqual(['interest:' + weekKey(NOW)]);
    expect(n[0].body).toContain('$1,750.00');
    expect(n[0].body).toContain('$3.02 a week at 9%'); // 1750 * 9% * 7/365
  });
  it('60% crossing, over-limit and at-the-line each get their own tone', () => {
    const t = (l: Partial<PaperLoan>) => buildNotices(state([loan(l)], []), NOW).find(x => x.id.startsWith('line') || x.id.startsWith('watch') || x.id.startsWith('ltv60'))!;
    expect(t({ ltvBps: 6100 }).id).toBe('ltv60:l1');
    expect(t({ ltvBps: 5000, health: 'watch' }).tone).toBe('warn');
    expect(t({ ltvBps: 7000, health: 'liquidatable' }).tone).toBe('bad');
    expect(buildNotices(state([loan({ ltvBps: 5900 })], []), NOW).some(x => x.id.startsWith('ltv60'))).toBe(false);
  });
  it('a sale and a release show once each, and old events are dropped', () => {
    const n = buildNotices(state([], [
      ev({ id: 's1', kind: 'sale', sharesUnits: '100000000', amountMicro: '720000000', loanId: 'l1' }),
      ev({ id: 'r1', kind: 'release', sharesUnits: '50000000', loanId: 'l1' }),
      ev({ id: 'old', kind: 'sale', createdAt: '2026-10-01T00:00:00Z' }),
    ]), NOW);
    expect(n.map(x => x.id).sort()).toEqual(['release:r1', 'sale:s1']);
    expect(n.find(x => x.id === 'sale:s1')!.body).toBe('1.0000 SPYX were sold at the sale line and $720.00 went to the loan.');
  });
  it('closed loans and an empty account give nothing', () => {
    expect(buildNotices(state([loan({ status: 'closed' })], []), NOW)).toEqual([]);
  });
});

describe('statements', () => {
  it('dec is exact and handles small and negative values', () => {
    expect(dec(1750000000n, 6)).toBe('1750.000000');
    expect(dec(5n, 6)).toBe('0.000005');
    expect(dec(-1234567n, 6)).toBe('-1.234567');
    expect(dec(694000000n, 8)).toBe('6.94000000');
  });
  const events: PaperEvent[] = [
    ev({ id: '1', kind: 'account_open', sharesUnits: '694000000', anchorNano: '720000000000', detail: { startUsd: 5000 }, createdAt: '2026-11-30T09:00:00Z' }),
    ev({ id: '2', kind: 'borrow', amountMicro: '800000000', sharesUnits: '300000000', loanId: 'l1', createdAt: '2026-12-02T09:00:00Z' }),
    ev({ id: '3', kind: 'repay', amountMicro: '300000898', loanId: 'l1', detail: { interestMicro: '898', principalMicro: '300000000' }, createdAt: '2026-12-05T09:00:00Z' }),
    ev({ id: '4', kind: 'sale', amountMicro: '720000000', sharesUnits: '100000000', loanId: 'l1', detail: { executionPriceNano: '720000000000', source: 'gateway-quote' }, createdAt: '2026-12-06T09:00:00Z' }),
    ev({ id: '5', kind: 'refused', detail: { code: 'R3', message: 'Over the =limit, "quoted"' }, createdAt: '2026-12-07T09:00:00Z' }),
  ];
  it('the month summary adds up from the events in that month only', () => {
    const s = summarize(events, '2026-12');
    expect([s.events, s.borrows, s.borrowedMicro, s.repaidMicro, s.interestMicro, s.principalRepaidMicro, s.sales, s.soldUnits, s.saleProceedsMicro, s.refusals])
      .toEqual([4, 1, 800000000n, 300000898n, 898n, 300000000n, 1, 100000000n, 720000000n, 1]);
    expect(summarize(events, '2026-11').events).toBe(1);
    expect(monthsWithActivity(events)).toEqual(['2026-12', '2026-11']);
  });
  it('the CSV has one row per event, oldest first, exact decimals, and survives quotes and formula characters', () => {
    const lines = toCsv(events).split(String.fromCharCode(10));
    expect(lines[0]).toBe(CSV_HEADER);
    expect(lines.length).toBe(1 + events.length + 1); // header + rows + trailing newline
    expect(lines[1]).toContain('account_open');
    expect(lines[3]).toBe('2026-12-05T09:00:00Z,repay,l1,300.000898,,,interest 0.000898; principal 300.000000');
    expect(lines[4]).toContain('sold at 720.000000000 (live quote)');
    // The refusal text begins with a letter ("R3 ..."), so check the quoting directly with a cell that starts with "=".
    const evil = toCsv([ev({ kind: 'refused', detail: { code: '=', message: 'x,"y"' }, createdAt: '2026-12-08T00:00:00Z' })]).split(String.fromCharCode(10))[1];
    expect(evil.endsWith(`"'= x,""y"""`)).toBe(true);
  });
});
