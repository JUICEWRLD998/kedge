import { describe, it, expect, vi, afterEach } from 'vitest';
import { deps, pointAt } from '@/lib/price/marketdata';
import { computeK, bootstrapK } from '@/lib/price/k';
import { hlMid } from '@/lib/price/hyperliquid';
import { currentAnchor, resetKCache } from '@/lib/price/service';

const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

// Real points from 2026-11-28 (probe E35 and the 18:00 UTC close lookup).
function stubMarket(overrides: Record<string, { ts: number; price: string } | 'fail'> = {}) {
  const base: Record<string, { ts: number; price: string }> = {
    SPYX: { ts: 1795777408, price: '729.595973480693' },
    SP500: { ts: 1795879060, price: '7288.75' },
    SPYON: { ts: 1795777408, price: '719.832901831106' },
    SPY: { ts: 1795802378, price: '727.360277281434' },
  };
  deps.nowS = () => 1795879070;
  deps.fetch = async (u: string) => {
    const sym = new URL(u).searchParams.get('symbol')!;
    const o = overrides[sym] ?? base[sym];
    if (o === 'fail') return new Response('{}', { status: 500 });
    const atS = Number(new URL(u).searchParams.get('timestamp'));
    // a point endpoint returns the last point at or before the asked time
    return ok({ symbol: sym, timestamp: Math.min(o.ts, atS), price: o.price });
  };
}
function stubHl(price = '7290.25') {
  vi.stubGlobal('fetch', vi.fn(async () => ok({ 'xyz:SP500': price, 'xyz:NVDA': '147.385' })));
}
afterEach(() => { vi.unstubAllGlobals(); resetKCache(); });

describe('market data points', () => {
  it('parses exact nano prices and measures age from the point timestamp', async () => {
    stubMarket();
    const p = await pointAt('SPYX', 1795871359);
    expect(p.priceNano).toBe(729_595_973_480n);
    expect(p.ageS).toBe(1795871359 - 1795777408); // 93,951 s = 26.1 h, as probed
  });
  it('perp query carries asset_class', async () => {
    let seen = '';
    deps.fetch = async (u: string) => { seen = u; return ok({ symbol: 'SP500', timestamp: 1, price: '1' }); };
    await pointAt('SP500', 5, 'perp');
    expect(seen).toContain('asset_class=perp');
  });
  it('a failed call throws, so a source can never be silently zero', async () => {
    stubMarket({ SPYX: 'fail' });
    await expect(pointAt('SPYX', 1795871359)).rejects.toThrow(/HTTP 500/);
  });
});

describe('k', () => {
  it('is tracker over perp scaled 1e12, rounded down', () => {
    expect(computeK(100n, 1000n)).toBe(100_000_000_000n); // 0.1
    expect(computeK(1n, 3n)).toBe(333_333_333_333n); // 0.333333333333, floored
  });
  it('refuses a zero perp', () => expect(() => computeK(1n, 0n)).toThrow());
  it('bootstraps from the close and keeps the tracker age (6.8 h stale at the close)', async () => {
    stubMarket({ SP500: { ts: 1795802396, price: '7290.65' } });
    const k = await bootstrapK(1795802400);
    expect(k.trackerAgeS).toBe(1795802400 - 1795777408);
    expect(k.perpAgeS).toBe(4);
    expect(k.kE12).toBe((729_595_973_480n * 1_000_000_000_000n) / 7_290_650_000_000n);
  });
});

describe('hyperliquid', () => {
  it('reads xyz:SP500', async () => {
    stubHl();
    expect(await hlMid()).toBe(7_290_250_000_000n);
  });
  it('throws when the coin is missing', async () => {
    const f = (async () => ok({ 'xyz:NVDA': '1' })) as unknown as typeof fetch;
    await expect(hlMid(f)).rejects.toThrow(/no xyz:SP500/);
  });
});

describe('currentAnchor', () => {
  const SAT = new Date('2026-11-28T13:10:00Z');
  it('weekend: perp method, closed, issuers skipped with a reason, every input listed with its age', async () => {
    stubMarket(); stubHl();
    const v = await currentAnchor(SAT);
    expect(v.marketState).toBe('closed');
    expect(v.anchor).toMatchObject({ ok: true, method: 'perp' });
    if (v.anchor.ok) {
      expect(v.anchor.skipped.map(s => s.name).sort()).toEqual(['SPY-robinhood', 'SPYON', 'SPYX']);
      // anchor = perp x k: about 729.5 on this fixture, not the 736 the plan assumed
      expect(v.anchor.priceNano).toBeGreaterThan(728_000_000_000n);
      expect(v.anchor.priceNano).toBeLessThan(731_000_000_000n);
    }
    expect(v.inputs.map(i => i.name)).toEqual(['perp', 'SPYX', 'hyperliquid', 'SPYON', 'SPY-robinhood']);
    expect(v.inputs.find(i => i.name === 'perp')!.ageS).toBe(10);
  });
  it('perp feeds 60 bp apart refuses with R2', async () => {
    stubMarket(); stubHl('7333.00');
    expect((await currentAnchor(SAT)).anchor).toMatchObject({ ok: false, code: 'R2' });
  });
  it('a stale perp refuses with R1', async () => {
    stubMarket({ SP500: { ts: 1795878000, price: '7288.75' } }); stubHl();
    expect((await currentAnchor(SAT)).anchor).toMatchObject({ ok: false, code: 'R1' });
  });
  it('an unreachable source refuses with R1 and says which input failed', async () => {
    stubMarket({ SP500: 'fail' }); stubHl();
    const v = await currentAnchor(SAT);
    expect(v.anchor).toMatchObject({ ok: false, code: 'R1' });
    expect(v.inputs.find(i => i.name === 'perp')!.note).toMatch(/HTTP 500/);
  });
});

describe('k follows the last close', () => {
  it('bootstraps at the most recent close, a new close gets a new k', async () => {
    const asked = new Set<number>();
    stubMarket(); stubHl();
    const inner = deps.fetch;
    deps.fetch = async (u: string) => { const q = new URL(u).searchParams; if (q.get('symbol') === 'SPYX') asked.add(Number(q.get('timestamp'))); return inner(u); };
    const mon = await currentAnchor(new Date('2026-11-30T03:00:00Z')); // Sunday night: last close is Friday 27 Nov 18:00 UTC
    expect(mon.k.atS).toBe(1795802400);
    const fri = await currentAnchor(new Date('2026-12-05T15:00:00Z')); // a week later: Friday 4 Dec 21:00 UTC
    expect(fri.k.atS).toBe(Date.parse('2026-12-04T21:00:00Z') / 1000);
    expect(asked.has(1795802400)).toBe(true);
  });
  it('SPYON is scaled by its own ratio at the close, so a tracker that sits 150 bp high does not move the anchor', async () => {
    stubMarket({ SPYX: { ts: 1795879060, price: '729.595973480693' }, SPYON: { ts: 1795879060, price: '740.77' } });
    stubHl();
    const v = await currentAnchor(new Date('2026-11-30T15:00:00Z')); // Monday, NYSE open
    expect(v.marketState).toBe('open');
    expect(v.anchor).toMatchObject({ ok: true, method: 'tracker', priceNano: 729_595_973_480n });
  });
});
