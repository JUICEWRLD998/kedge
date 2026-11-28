import { describe, it, expect } from 'vitest';
import { checkSellAgainstLien } from '@/lib/credit/lien';

const held = 189_732n;
describe('lien', () => {
  it('the borrower may sell shares that are not pledged', () =>
    expect(checkSellAgainstLien({ heldUnits: held, pledgedUnits: 100_000n, sellUnits: 89_732n, liquidating: false })).toEqual({ ok: true }));
  it('the borrower may not sell pledged shares, with R7', () => {
    const r = checkSellAgainstLien({ heldUnits: held, pledgedUnits: held, sellUnits: 1n, liquidating: false });
    expect(r).toMatchObject({ ok: false, code: 'R7' });
    expect(r.ok === false && r.message).toContain('only a liquidation');
  });
  it('selling one unit more than the free shares is refused', () =>
    expect(checkSellAgainstLien({ heldUnits: held, pledgedUnits: 100_000n, sellUnits: 89_733n, liquidating: false })).toMatchObject({ code: 'R7' }));
  it('a liquidation may sell pledged shares, but never more than were pledged', () => {
    expect(checkSellAgainstLien({ heldUnits: held, pledgedUnits: held, sellUnits: held, liquidating: true })).toEqual({ ok: true });
    expect(checkSellAgainstLien({ heldUnits: held, pledgedUnits: 100_000n, sellUnits: 100_001n, liquidating: true })).toMatchObject({ code: 'R7' });
  });
  it('a liquidation cannot sell shares the wallet does not hold', () =>
    expect(checkSellAgainstLien({ heldUnits: 50_000n, pledgedUnits: held, sellUnits: 100_000n, liquidating: true })).toMatchObject({ code: 'R7' }));
});
