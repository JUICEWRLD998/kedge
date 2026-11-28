/** Exact decimal-string to integer-unit parsing. Never uses floats. Extra digits are truncated toward zero. */
export function parseUnits(s: string, decimals: number): bigint {
  const t = s.trim();
  if (!/^\d+(\.\d+)?$/.test(t)) throw new Error(`not a positive decimal: "${s}"`);
  const [whole, frac = ''] = t.split('.');
  const f = (frac + '0'.repeat(decimals)).slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(f || '0');
}

export const parseUsdc = (s: string) => parseUnits(s, 6);

/** Micro-USDC to a dollar string with at least 2 and at most 6 decimals. */
export function formatUsd(micro: bigint, minDecimals = 2): string {
  const neg = micro < 0n;
  const m = neg ? -micro : micro;
  const whole = m / 1_000_000n;
  let frac = (m % 1_000_000n).toString().padStart(6, '0');
  while (frac.length > minDecimals && frac.endsWith('0')) frac = frac.slice(0, -1);
  return `${neg ? '-' : ''}$${whole}.${frac}`;
}

/** Dollars rounded DOWN to cents, for limits and balances: a shown limit must never exceed the real one. */
export function formatUsdFloor(micro: bigint): string {
  const cents = (micro < 0n ? 0n : micro) / 10_000n;
  return `$${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`;
}

/** Integer units to an exact decimal string with trailing zeros trimmed: (189732n, 8) -> "0.00189732". */
export function formatUnits(units: bigint, decimals: number): string {
  const neg = units < 0n;
  const u = neg ? -units : units;
  const s = u.toString().padStart(decimals + 1, '0');
  const whole = s.slice(0, -decimals) || '0';
  const frac = s.slice(-decimals).replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole}${frac ? '.' + frac : ''}`;
}
