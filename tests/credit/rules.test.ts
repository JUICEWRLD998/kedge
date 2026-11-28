import { describe, it, expect } from 'vitest';
import { parseUnits, parseUsdc, formatUsd, formatUsdFloor } from '@/lib/credit/money';
import { transition, canTransition, isFinal, ALL_STATUSES } from '@/lib/credit/state';
import { checkNoLeverage } from '@/lib/credit/noleverage';
import { checkOrigination } from '@/lib/credit/origination';
import { computeAnchor } from '@/lib/credit/anchor';
import { refusals } from '@/lib/credit/refusals';

describe('money', () => {
  it('parses exactly, with no float drift', () => {
    expect(parseUsdc('0.1')).toBe(100_000n);
    expect(parseUsdc('0.000005')).toBe(5n);
    expect(parseUnits('0.00189732', 8)).toBe(189_732n);
    expect(parseUsdc('1.4000000001')).toBe(1_400_000n); // extra digits truncate, never round up
  });
  it('rejects negatives, blanks and exponents', () => {
    for (const bad of ['', '-1', '1e3', 'abc', '1.']) expect(() => parseUsdc(bad)).toThrow();
  });
  it('rounds a shown limit DOWN to cents', () => {
    expect(formatUsdFloor(488_749n)).toBe('$0.48');
    expect(formatUsdFloor(499_999n)).toBe('$0.49');
    expect(formatUsdFloor(-5n)).toBe('$0.00');
  });
  it('formats dollars with 2 to 6 decimals', () => {
    expect(formatUsd(400_000n)).toBe('$0.40');
    expect(formatUsd(400_005n)).toBe('$0.400005');
    expect(formatUsd(1_000_000n)).toBe('$1.00');
  });
});

describe('state machine', () => {
  it('follows the legal loan path', () => {
    let s = transition('draft', 'pledged');
    s = transition(s, 'open');
    s = transition(s, 'repaid');
    expect(transition(s, 'closed')).toBe('closed');
  });
  it('a liquidation can end open (partial) or liquidated (full)', () => {
    expect(transition('liquidating', 'open')).toBe('open');
    expect(transition('liquidating', 'liquidated')).toBe('liquidated');
  });
  it('refuses to skip steps or go backwards', () => {
    expect(() => transition('draft', 'open')).toThrow(/illegal/);
    expect(() => transition('open', 'closed')).toThrow(/illegal/);
    expect(() => transition('repaid', 'open')).toThrow(/illegal/);
  });
  it('final states have no exits', () => {
    for (const s of ['closed', 'liquidated', 'closed_unfunded', 'failed'] as const) {
      expect(isFinal(s)).toBe(true);
      for (const to of ALL_STATUSES) expect(canTransition(s, to)).toBe(false);
    }
  });
});

describe('no leverage', () => {
  it('refuses a buy funded by borrowed dollars', () => {
    const r = checkNoLeverage({ availableUsdcMicro: 450_000n, outstandingPrincipalMicro: 400_000n, buyNotionalMicro: 400_000n });
    expect(r).toMatchObject({ ok: false, code: 'R6' });
    expect(r.ok === false && r.message).toContain('$0.05');
  });
  it('allows a buy within the dollars the borrower owns', () =>
    expect(checkNoLeverage({ availableUsdcMicro: 450_000n, outstandingPrincipalMicro: 400_000n, buyNotionalMicro: 50_000n })).toEqual({ ok: true }));
  it('treats a negative own balance as zero', () =>
    expect(checkNoLeverage({ availableUsdcMicro: 100_000n, outstandingPrincipalMicro: 400_000n, buyNotionalMicro: 1n })).toMatchObject({ code: 'R6' }));
});

describe('origination', () => {
  const good = computeAnchor({ perpNano: 7_288_750_000_000n, perpAgeS: 2, hlNano: 7_290_250_000_000n, kE12: 100_970_000_000n, issuers: [], state: 'closed' });
  const value = 1_396_427n;
  const base = { anchor: good, state: 'closed' as const, valueMicro: value, principalMicro: 400_000n, live: true, allowlisted: true, bookAvailableMicro: 500_000n };

  it('approves $0.40 against $1.40 of stock on a weekend (29%)', () => expect(checkOrigination(base)).toMatchObject({ ok: true, maxMicro: 488_749n }));
  it('refuses 40% on a weekend with R3 and the exact limit', () => {
    const r = checkOrigination({ ...base, principalMicro: 560_000n });
    expect(r).toMatchObject({ ok: false, code: 'R3' });
    expect(r.ok === false && r.message).toBe("NYSE is closed, so you can borrow up to 35% of your shares' value: $0.48. You asked for $0.56.");
  });
  it('on a weekday, 55% is refused with R4', () => expect(checkOrigination({ ...base, state: 'open', principalMicro: 770_000n })).toMatchObject({ code: 'R4' }));
  it('refuses below the minimum with R10', () => expect(checkOrigination({ ...base, principalMicro: 50_000n })).toMatchObject({ code: 'R10' }));
  it('refuses a LIVE loan from a stranger with R9, but PREVIEW runs the same math', () => {
    expect(checkOrigination({ ...base, allowlisted: false })).toMatchObject({ code: 'R9' });
    expect(checkOrigination({ ...base, allowlisted: false, live: false })).toMatchObject({ ok: true });
  });
  it('refuses when the book is short with R8', () => expect(checkOrigination({ ...base, bookAvailableMicro: 100_000n })).toMatchObject({ code: 'R8' }));
  it('refuses when the anchor is stale with R1 and keeps the age in the message', () => {
    const stale = computeAnchor({ perpNano: 7_288_750_000_000n, perpAgeS: 300, hlNano: 7_290_250_000_000n, kE12: 100_970_000_000n, issuers: [], state: 'closed' });
    const r = checkOrigination({ ...base, anchor: stale });
    expect(r).toMatchObject({ ok: false, code: 'R1' });
    expect(r.ok === false && r.message).toContain('300s');
  });
  it('refuses when the two perp feeds disagree with R2', () => {
    const bad = computeAnchor({ perpNano: 7_288_750_000_000n, perpAgeS: 2, hlNano: 7_400_000_000_000n, kE12: 100_970_000_000n, issuers: [], state: 'closed' });
    expect(checkOrigination({ ...base, anchor: bad })).toMatchObject({ ok: false, code: 'R2' });
  });
});

describe('refusal copy', () => {
  it('fire sale says 1.5% to match the measured guard', () => expect(refusals.fireSale('0.0019', 210n).message).toContain('The limit is 1.5%'));
  it('no refusal leaks a placeholder or NaN', () => {
    const all = [
      refusals.anchorStale(300), refusals.feedsDisagree(60), refusals.overLimitClosed(1n, 2n), refusals.overLimitOpen(1n, 2n),
      refusals.fireSale('1', 100n), refusals.noLeverage(0n), refusals.collateralDestination('x'), refusals.bookShort(0n),
      refusals.notAllowlisted(), refusals.belowMin(),
    ];
    for (const x of all) expect(x.message).not.toMatch(/\$\{|undefined|NaN/);
  });
});
