import { PARAMS } from './params';
import { formatUsd, formatUsdFloor } from './money';

export type RefusalCode = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10' | 'R11';
export type Refusal = { ok: false; code: RefusalCode; message: string };

const pct = (bps: number) => `${bps / 100}%`;
const r = (code: RefusalCode, message: string): Refusal => ({ ok: false, code, message });

export const refusals = {
  anchorStale: (ageS: number) =>
    r('R1', `Can't price SPYX right now: the S&P perp hasn't updated for ${ageS}s. New loans and liquidations are paused. Repaying still works.`),
  feedsDisagree: (bp: number) =>
    r('R2', `The two S&P perp feeds are ${bp} bp apart. Kedge is paused until they agree. Repaying still works.`),
  sourcesDisagree: (bp: number) =>
    r('R11', `Price sources disagree by ${bp} bp (limit ${PARAMS.sourceSpreadBps}). New loans and liquidations are paused until they agree. Repaying still works.`),
  overLimitClosed: (maxMicro: bigint, askMicro: bigint) =>
    r('R3', `NYSE is closed, so you can borrow up to ${pct(PARAMS.maxLtvClosedBps)} of your shares' value: ${formatUsdFloor(maxMicro)}. You asked for ${formatUsd(askMicro)}.`),
  overLimitOpen: (maxMicro: bigint, askMicro: bigint) =>
    r('R4', `You can borrow up to ${pct(PARAMS.maxLtvOpenBps)} of your shares' value: ${formatUsdFloor(maxMicro)}. You asked for ${formatUsd(askMicro)}.`),
  fireSale: (shares: string, underBps: bigint) =>
    r('R5', `Won't sell: the best price for ${shares} SPYX is ${Number(underBps) / 100}% under the anchor. The limit is ${pct(PARAMS.saleGuardBps)}. Kedge checks again in a minute.`),
  noLeverage: (ownMicro: bigint) =>
    r('R6', `Borrowed dollars can't buy stocks in Kedge. You have ${formatUsdFloor(ownMicro)} of your own to invest.`),
  pledgedShares: () =>
    r('R7', 'These shares are pledged to an open loan, so only a liquidation of that loan can sell them.'),
  bookShort: (availMicro: bigint) => r('R8', `The book has ${formatUsdFloor(availMicro)} to lend right now.`),
  notAllowlisted: () =>
    r('R9', `Live loans are limited to the builder's test wallets during judging. Everything up to the signature runs live.`),
  liveCap: () => r('R9', `Live loans are capped at ${formatUsd(PARAMS.liveCapMicro)} each.`),
  belowMin: () => r('R10', `The smallest loan is ${formatUsd(PARAMS.minLoanMicro)}.`),
};

/** The refusal that matches a failed anchor. One place, so loans and liquidations can never word it differently. */
export function anchorRefusal(a: { code: 'R1' | 'R2' | 'R11'; detail: string }): Refusal {
  const bp = Number(/(\d+) bp/.exec(a.detail)?.[1] ?? 0);
  const age = Number(/(\d+)s/.exec(a.detail)?.[1] ?? 0);
  return a.code === 'R1' ? refusals.anchorStale(age) : a.code === 'R2' ? refusals.feedsDisagree(bp) : refusals.sourcesDisagree(bp);
}
