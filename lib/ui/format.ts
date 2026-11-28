import { formatUnits, formatUsdFloor } from '@/lib/credit/money';

// Display formatting for the UI. Money is micro-USDC (bigint); shares are base units with 8 decimals.
const commas = (w: string) => w.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Dollars rounded DOWN to cents, with thousands commas: $1,330.00. */
export const usd2 = (micro: bigint) => {
  const [w, f] = formatUsdFloor(micro).slice(1).split('.');
  return `$${commas(w)}.${f}`;
};

/** Dollars truncated to d decimals, with commas: usdN(665000004n, 6) is $665.000004. */
export const usdN = (micro: bigint, d: number) => {
  const neg = micro < 0n;
  const m = neg ? -micro : micro;
  const frac = (m % 1_000_000n).toString().padStart(6, '0').slice(0, d);
  return `${neg ? '-' : ''}$${commas((m / 1_000_000n).toString())}${d ? '.' + frac : ''}`;
};

/** 2.6085 SPYX; tiny holdings keep all 8 decimals so they never read as zero. */
export const sharesText = (u: bigint, dec = 8) => {
  const [w, f = ''] = formatUnits(u, dec).split('.');
  const keep = w === '0' && f.length > 4 ? 8 : 4;
  return `${w}.${(f + '00000000').slice(0, keep)} SPYX`;
};

export const secsLabel = (n: number) =>
  n < 60 ? `${n} s` : n < 3600 ? `${Math.floor(n / 60)} min ${n % 60} s` : `${Math.floor(n / 3600)} h ${Math.floor((n % 3600) / 60)} min`;

/** A ledger row's name in the borrower's words. */
export const KIND: Record<string, string> = {
  pledge: 'Shares pledged, held in your wallet',
  disburse: 'Cash borrowed',
  repay: 'Repaid, interest first',
  release: 'Shares released',
  liq_sell: 'Shares sold at the sale line',
  proceeds_to_book: 'Debt paid from the sale',
  surplus_to_borrower: 'The rest of the sale, back to you',
};
