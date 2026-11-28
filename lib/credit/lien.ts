import { refusals, type Refusal } from './refusals';

/**
 * The lien (option 2: transfers need $5, so pledged shares stay in the borrower's Gateway wallet).
 * Pledged shares cannot be sold or moved by anyone except a liquidation of that loan.
 * Unpledged shares are the borrower's to sell at any time.
 */
export function checkSellAgainstLien(a: { heldUnits: bigint; pledgedUnits: bigint; sellUnits: bigint; liquidating: boolean }): { ok: true } | Refusal {
  if (a.liquidating && a.sellUnits <= a.pledgedUnits && a.sellUnits <= a.heldUnits) return { ok: true };
  const free = a.heldUnits - a.pledgedUnits;
  if (!a.liquidating && a.sellUnits <= (free > 0n ? free : 0n)) return { ok: true };
  return refusals.pledgedShares();
}
