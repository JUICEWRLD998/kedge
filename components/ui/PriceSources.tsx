import type { AnchorJson } from '@/lib/price/json';
import { secsLabel } from '@/lib/ui/format';
import k from './kit.module.css';
import s from './PriceSources.module.css';

// Input names in plain words. The perp inputs are index levels; the rest are SPYX-sized prices.
const NAMES: Record<string, { name: string; venue: string; index?: boolean }> = {
  perp: { name: 'S&P 500 perp', venue: 'True Markets', index: true },
  hyperliquid: { name: 'S&P 500 perp', venue: 'Hyperliquid', index: true },
  SPYON: { name: 'Ondo SPY token', venue: 'Last pool trade' },
  'SPY-robinhood': { name: 'Robinhood SPY token', venue: 'Issuer price' },
};
const nano = (n: string) => Number(BigInt(n)) / 1e9;
const fmt = (x: number, money: boolean) => `${money ? '$' : ''}${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Every input the anchor price was built from, with its age and whether it was used. */
export function PriceSources({ anchor }: { anchor: AnchorJson }) {
  return (
    <div className={s.scroll}>
      <table className={s.table}>
        <thead>
          <tr><th scope="col">Input</th><th scope="col" className={s.n}>Price</th><th scope="col" className={`${s.n} ${s.age}`}>Age</th><th scope="col" className={s.n}>Status</th></tr>
        </thead>
        <tbody>
          {anchor.inputs.map(i => {
            const m = NAMES[i.name] ?? { name: i.name, venue: '' };
            const used = anchor.ok && anchor.used.includes(i.name);
            const why = anchor.ok ? anchor.skipped.find(x => x.name === i.name)?.why : undefined;
            const status = used ? 'Used'
              : i.name === 'hyperliquid' ? 'Cross-check'
              : i.note !== 'ok' ? 'No answer'
              : why?.startsWith('stale') ? 'Too old'
              : why === 'market closed' ? 'NYSE closed'
              : 'Not used';
            return (
              <tr key={i.name}>
                <td><span className={s.name}>{m.name}</span><span className={s.venue}>{m.venue}</span></td>
                <td className={`${s.n} num`}>{i.priceNano ? fmt(nano(i.priceNano), !m.index) : '—'}</td>
                <td className={`${s.n} ${s.age} num`}>{i.ageS === null ? '—' : secsLabel(i.ageS)}</td>
                <td className={s.n}><span className={k.badge} data-tone={used ? 'positive' : undefined}>{status}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
