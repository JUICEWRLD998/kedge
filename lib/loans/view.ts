import { PARAMS } from '@/lib/credit/params';
import { debtMicro, interestMicro } from '@/lib/credit/interest';
import { valueMicro, ltvBps, maxBorrowMicro, health, type MarketState, type Health } from '@/lib/credit/ltv';

export type LoanRow = {
  id: string; status: string; mode: string; sharesUnits: bigint; sharesDecimals: number; principalMicro: bigint; aprBps: number;
  openedAt: Date | null; closedAt: Date | null;
};

export type LoanView = {
  id: string; status: string; mode: string;
  sharesUnits: string; principalMicro: string; interestMicro: string; debtMicro: string; valueMicro: string;
  ltvBps: number; health: Health; maxBorrowMicro: string; liquidationLtvBps: number; secondsOpen: number;
};

/** Debt ticks every second from openedAt; it stops at closedAt. Nothing here is stored, so it can never drift. */
export function loanView(l: LoanRow, anchorNano: bigint, state: MarketState, now: Date): LoanView {
  const end = l.closedAt ?? now;
  const secs = l.openedAt ? Math.max(0, Math.floor((end.getTime() - l.openedAt.getTime()) / 1000)) : 0;
  const interest = l.openedAt ? interestMicro(l.principalMicro, secs, l.aprBps) : 0n;
  const debt = l.openedAt ? debtMicro(l.principalMicro, secs) : l.principalMicro;
  const value = valueMicro(l.sharesUnits, anchorNano, l.sharesDecimals);
  const ltv = ltvBps(debt, value);
  return {
    id: l.id, status: l.status, mode: l.mode,
    sharesUnits: l.sharesUnits.toString(), principalMicro: l.principalMicro.toString(), interestMicro: interest.toString(),
    debtMicro: debt.toString(), valueMicro: value.toString(), ltvBps: Number(ltv), health: health(ltv, state),
    maxBorrowMicro: maxBorrowMicro(value, state).toString(), liquidationLtvBps: PARAMS.liqLtvBps, secondsOpen: secs,
  };
}
