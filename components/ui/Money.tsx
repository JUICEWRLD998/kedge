import { usdN } from '@/lib/ui/format';
import k from './kit.module.css';

/** Dollars with the cents in full ink and any decimals past the cents quieter: for the one figure that accrues by the second. */
export function Money({ micro, decimals = 2 }: { micro: bigint; decimals?: number }) {
  const full = usdN(micro, decimals);
  if (decimals <= 2) return <span className="num">{full}</span>;
  const cut = full.length - (decimals - 2);
  return <span className="num">{full.slice(0, cut)}<span className={k.fine}>{full.slice(cut)}</span></span>;
}

/** A small status icon for alerts. */
export function AlertIcon() {
  return (
    <svg className={k.alertIcon} viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 4.75v3.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="11" r="0.9" fill="currentColor" />
    </svg>
  );
}
