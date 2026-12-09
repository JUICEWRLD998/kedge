import { describe, it, expect } from 'vitest';
import { interestMicro } from '@/lib/credit/interest';
import { valueMicro, maxBorrowMicro, ltvBps, health } from '@/lib/credit/ltv';
import { marketState, lastClose } from '@/lib/credit/calendar';
import { computeAnchor } from '@/lib/credit/anchor';
import { planSale, guardOk } from '@/lib/credit/liquidation';

const SHARES = 189_732n; // 0.00189732 SPYX, the real P0 buy
const ANCHOR = 736_000_000_000n; // $736 in nano-USD

describe('interest', () => {
  it('$0.40 at 9% for one hour owes 5 micro, rounded up', () => expect(interestMicro(400_000n, 3600)).toBe(5n));
  it('zero seconds owes nothing', () => expect(interestMicro(400_000n, 0)).toBe(0n));
});

describe('limits', () => {
  const value = valueMicro(SHARES, ANCHOR, 8);
  it('values 0.00189732 SPYX at $736 as $1.396427', () => expect(value).toBe(1_396_427n));
  it('weekend limit on $1.40 of stock is about $0.49', () => expect(maxBorrowMicro(value, 'closed')).toBe(488_749n));
  it('weekday limit is 50%', () => expect(maxBorrowMicro(value, 'open')).toBe(698_213n));
  it('29% LTV is healthy on a weekend, 36% is watch', () => {
    expect(health(ltvBps(400_000n, value), 'closed')).toBe('healthy');
    expect(health(ltvBps(500_000n, value), 'closed')).toBe('watch');
  });
  it('70% is liquidatable', () => expect(health(7000n, 'open')).toBe('liquidatable'));
});

describe('calendar', () => {
  it('Saturday 2026-11-28 is closed', () => expect(marketState(new Date('2026-11-28T13:00:00Z'))).toBe('closed'));
  it('2026-11-27 closes at 13:00 ET (18:00 UTC)', () => {
    expect(marketState(new Date('2026-11-27T17:59:00Z'))).toBe('open');
    expect(marketState(new Date('2026-11-27T18:00:00Z'))).toBe('closed');
  });
  it('Monday 2026-11-30 10:00 ET is open', () => expect(marketState(new Date('2026-11-30T15:00:00Z'))).toBe('open'));
  it('2026-12-25 is closed', () => expect(marketState(new Date('2026-12-25T16:00:00Z'))).toBe('closed'));
});

describe('anchor', () => {
  const base = { perpNano: 7_288_750_000_000n, perpAgeS: 2, hlNano: 7_290_250_000_000n, kE12: 100_970_000_000n };
  const issuers = [
    { name: 'SPYX', priceNano: 729_595_000_000n, ageS: 93951 },
    { name: 'SPYON', priceNano: 740_320_000_000n, ageS: 30 },
  ];
  it('closed market uses only the perp and skips every issuer', () => {
    const a = computeAnchor({ ...base, issuers, state: 'closed' });
    expect(a.ok && a.method).toBe('perp');
    expect(a.ok && a.skipped.length).toBe(2);
  });
  it('open market: SPYX is primary; a stale tracker is dropped and the fresh scaled issuer is median-ed with the perp', () => {
    const a = computeAnchor({ ...base, issuers: [], tracker: issuers[0], state: 'open' }); // SPYX 26 h old
    expect(a.ok && a.method).toBe('perp');
    expect(a.ok && a.skipped.map(s => s.name)).toEqual(['SPYX']);
    const b = computeAnchor({ ...base, issuers: [{ name: 'SPYON', priceNano: 736_000_000_000n, ageS: 30 }], state: 'open' });
    expect(b.ok && b.method).toBe('median');
  });
  it('SPYON does not move the anchor while SPYX is fresh', () => {
    const spyx = { name: 'SPYX', priceNano: 721_020_000_000n, ageS: 19 };
    const lo = computeAnchor({ ...base, kE12: 99_000_000_000n, tracker: spyx, issuers: [{ name: 'SPYON', priceNano: 721_300_000_000n, ageS: 5 }], state: 'open' });
    const hi = computeAnchor({ ...base, kE12: 99_000_000_000n, tracker: spyx, issuers: [{ name: 'SPYON', priceNano: 724_000_000_000n, ageS: 5 }], state: 'open' });
    expect(lo.ok && lo.priceNano).toBe(721_020_000_000n);
    expect(hi.ok && hi.priceNano).toBe(721_020_000_000n);
  });
  it('inputs 80 bp apart refuse with R11', () => {
    const a = computeAnchor({ ...base, kE12: 99_000_000_000n, tracker: { name: 'SPYX', priceNano: 721_020_000_000n, ageS: 19 }, issuers: [{ name: 'SPYON', priceNano: 726_800_000_000n, ageS: 5 }], state: 'open' });
    expect(a).toMatchObject({ ok: false, code: 'R11' });
  });
  it('stale perp refuses with R1', () =>
    expect(computeAnchor({ ...base, perpAgeS: 300, issuers, state: 'closed' })).toMatchObject({ ok: false, code: 'R1' }));
  it('disagreeing perp feeds refuse with R2', () =>
    expect(computeAnchor({ ...base, hlNano: 7_400_000_000_000n, issuers, state: 'closed' })).toMatchObject({ ok: false, code: 'R2' }));
});

describe('liquidation', () => {
  const value = 1_396_427n;
  it('no sale when already under target', () =>
    expect(planSale({ debt: 400_000n, value, shares: SHARES, venueMinMicro: 100_000n })).toEqual({ kind: 'none' }));
  it('sells part when over target and the remainder stays above the minimum', () => {
    const p = planSale({ debt: 1_000_000n, value, shares: SHARES, venueMinMicro: 100_000n });
    expect(p.kind).toBe('partial');
  });
  it('closes the whole loan when a partial sale would leave dust', () =>
    expect(planSale({ debt: 1_300_000n, value, shares: SHARES, venueMinMicro: 400_000n })).toEqual({ kind: 'full' }));
  it('guard allows a 70 bp spread and refuses 200 bp', () => {
    expect(guardOk(730_760_000_000n, ANCHOR).ok).toBe(true);
    expect(guardOk(721_000_000_000n, ANCHOR).ok).toBe(false);
  });
});

describe('lastClose', () => {
  const iso = (t: Date) => new Date(lastClose(t) * 1000).toISOString();
  it('weekend points at Friday close', () => expect(iso(new Date('2026-12-05T15:00:00Z'))).toBe('2026-12-04T21:00:00.000Z'));
  it('the 27 Nov early close is 18:00 UTC', () => expect(iso(new Date('2026-11-29T12:00:00Z'))).toBe('2026-11-27T18:00:00.000Z'));
  it('a weekday before the open points at the previous day', () => expect(iso(new Date('2026-12-08T13:00:00Z'))).toBe('2026-12-07T21:00:00.000Z'));
  it('a weekday after the close points at today', () => expect(iso(new Date('2026-12-08T22:00:00Z'))).toBe('2026-12-08T21:00:00.000Z'));
  it('skips the 25 Dec holiday', () => expect(iso(new Date('2026-12-26T12:00:00Z'))).toBe('2026-12-24T18:00:00.000Z'));
  it('uses the summer offset (UTC-4) in July', () => expect(iso(new Date('2026-07-07T12:00:00Z'))).toBe('2026-07-06T20:00:00.000Z'));
});
