import { describe, it, expect } from 'vitest';
import { loadCandles, weekendsFrom } from '@/lib/paper/whatif';
import { weekendPath, scalePath, pathMoves } from '@/lib/paper/replay';

const failing = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
const NOW = Date.parse('2026-12-09T13:00:00Z');

describe('weekend history (frozen snapshot)', () => {
  it('serves every finished weekend with Hyperliquid unreachable', async () => {
    const cs = await loadCandles(failing, NOW);
    const ws = weekendsFrom(cs, NOW);
    expect(ws.length).toBeGreaterThanOrEqual(12);
    expect(ws[0].id).toBe('2026-12-04'); // newest finished Friday
  });
  it('finds the known big up-weekend of 2026-11-20 (positive control for the scan)', async () => {
    const ws = weekendsFrom(await loadCandles(failing, NOW + 1), NOW);
    const w = ws.find(x => x.id === '2026-11-20')!;
    expect(w.endBp).toBeGreaterThan(300);
    expect(w.endBp).toBeLessThan(600);
  });
  it('lists only complete weekends: none that ends after "now"', async () => {
    const early = Date.parse('2026-11-22T00:00:00Z');
    const ws = weekendsFrom(await loadCandles(failing, NOW + 2), early);
    expect(ws.every(w => w.endMs <= early)).toBe(true);
    expect(ws.find(w => w.id === '2026-11-20')).toBeUndefined();
  });
  it('flipping that weekend and scaling it ×12 gives a fall of about half', async () => {
    const cs = await loadCandles(failing, NOW + 3);
    const w = weekendsFrom(cs, NOW).find(x => x.id === '2026-11-20')!;
    const m = pathMoves(scalePath(weekendPath(cs, w.startMs, w.endMs), 12, true));
    expect(m.endBp).toBeLessThan(-4000);
    expect(m.endBp).toBeGreaterThan(-9000);
  });
});
