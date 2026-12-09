import { describe, it, expect } from 'vitest';
import { coachLine, whyPrice } from '@/lib/app/coach';
import type { AnchorJson, PaperLoan } from '@/lib/app/types';

const loan = (o: Partial<PaperLoan> = {}): PaperLoan => ({
  id: 'l', status: 'open', sharesUnits: '694000000', principalMicro: '1750000000', interestMicro: '0', debtMicro: '1750000000', valueMicro: '5000000000',
  ltvBps: 3500, health: 'healthy', maxLtvBps: 3500, liqThresholdBps: 7000, maxBorrowMicro: '1750000000', saleLineNano: '360000000000',
  openedAt: '2026-12-09T00:00:00Z', closedAt: null, aprBps: 900, targetLtvBps: 5000, ...o,
});
const PRICE = '720000000000';

describe('coachLine', () => {
  it("healthy: distance to the sale line and the price that triggers it, from the loan's own numbers", () => {
    expect(coachLine(loan(), PRICE)).toBe('You are 35 points from the sale line. SPYX would have to fall about 50%, to $360.00, before Kedge sells.');
  });
  it('over the limit but below the sale line', () => {
    expect(coachLine(loan({ ltvBps: 5000, health: 'watch' }), PRICE)).toContain('over the 35% borrowing limit but 20 points short of the sale line');
  });
  it('at the sale line', () => expect(coachLine(loan({ ltvBps: 7000, health: 'liquidatable' }), PRICE)).toContain('at its sale line'));
  it('closed loans get no coaching; a missing price still gives a true sentence', () => {
    expect(coachLine(loan({ status: 'closed' }), PRICE)).toBe('');
    expect(coachLine(loan(), null)).toBe('You are 35 points from the sale line.');
  });
  it('never tells anyone what to buy, sell or hold', () => {
    for (const l of [loan(), loan({ ltvBps: 5000, health: 'watch' }), loan({ ltvBps: 7000, health: 'liquidatable' })]) expect(coachLine(l, PRICE)).not.toMatch(/\b(should|buy|hold)\b/i);
  });
});

describe('whyPrice', () => {
  const a = (o: Partial<AnchorJson>): AnchorJson => ({ ok: true, method: 'perp', priceNano: PRICE, used: ['perp', 'hyperliquid'], skipped: [{ name: 'SPYX', why: 'market closed' }], marketState: 'closed', at: '', k: { kE12: '0', atS: 0, trackerAgeS: 0 }, inputs: [], ...o });
  it('says what set the price and what was left out', () => {
    const t = whyPrice(a({}));
    expect(t).toContain('perpetual future');
    expect(t).toContain('perp, hyperliquid');
    expect(t).toContain('Not used: SPYX (market closed)');
  });
  it('explains a pause and says repaying works', () => expect(whyPrice(a({ ok: false, detail: 'perp age 300s' }))).toBe('Pricing is paused: perp age 300s. Repaying still works.'));
});
