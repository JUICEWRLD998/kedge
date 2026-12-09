import type { AnchorJson, PaperLoan } from './types';

const nano = (s: string) => Number(s) / 1e9;
const pts = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)} points`;

/**
 * One plain sentence per open loan, built only from the loan's own numbers and today's price. No model, so it cannot be wrong about a figure.
 * Wording changes with how close the loan is to its sale line; it never says what to do with money.
 */
export function coachLine(loan: PaperLoan, priceNano: string | null): string {
  if (loan.status !== 'open') return '';
  const away = loan.liqThresholdBps - loan.ltvBps;
  const sale = loan.saleLineNano ? nano(loan.saleLineNano) : null;
  const price = priceNano ? nano(priceNano) : null;
  const fall = sale && price && price > 0 ? Math.max(0, (1 - sale / price) * 100) : null;
  if (loan.health === 'liquidatable') return 'This loan is at its sale line. Repaying part of it, or adding shares, moves it back.';
  if (loan.health === 'watch') return `This loan is over the ${loan.maxLtvBps / 100}% borrowing limit but ${pts(away)} short of the sale line. Repaying part of it brings it back under.`;
  if (fall !== null && sale !== null) return `You are ${pts(away)} from the sale line. SPYX would have to fall about ${fall.toFixed(0)}%, to $${sale.toFixed(2)}, before Kedge sells.`;
  return `You are ${pts(away)} from the sale line.`;
}

/** Two lines under the price: what set it, and what was left out and why. */
export function whyPrice(a: AnchorJson | undefined): string {
  if (!a) return '';
  if (!a.ok) return `Pricing is paused: ${a.detail ?? 'the price sources disagree or are stale'}. Repaying still works.`;
  const used = a.used?.length ? a.used.join(', ') : 'the S&P perp';
  const how = a.method === 'perp' ? 'the S&P 500 perpetual future, scaled to SPYX at the last NYSE close' : a.method === 'tracker' ? "SPYX's own fresh price while NYSE is open" : 'the median of the fresh sources';
  const skipped = (a.skipped ?? []).map(s => `${s.name} (${s.why})`);
  return `Set by ${how} · ${used}.${skipped.length ? ` Not used: ${skipped.join('; ')}.` : ''}`;
}
