'use client';
import { useEffect, useState } from 'react';
import type { AnchorJson } from '@/lib/price/json';
import { usdN } from '@/lib/ui/format';
import s from './Header.module.css';

/** NYSE status and the live SPYX price, polled every 10 s. A feed that fails says so; a stale price never reads as fresh. */
export function MarketPill() {
  const [a, setA] = useState<AnchorJson | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    const pull = async () => {
      try {
        const j = (await (await fetch('/api/anchor', { cache: 'no-store' })).json()) as AnchorJson;
        if (on) { setA(j); setFailed(false); }
      } catch { if (on) setFailed(true); }
    };
    pull();
    const t = setInterval(pull, 10_000);
    return () => { on = false; clearInterval(t); };
  }, []);

  const ok = !!a && a.ok && !failed;
  const open = a?.marketState === 'open';
  const tone = !a && !failed ? 'idle' : !ok ? 'down' : open ? 'open' : 'closed';
  const long = tone === 'idle' ? 'Loading price' : tone === 'down' ? 'Price paused' : open ? 'NYSE open' : 'NYSE closed';
  const short = tone === 'idle' ? 'Loading' : tone === 'down' ? 'Paused' : open ? 'Open' : 'Closed';
  return (
    <p className={s.pill} data-tone={tone} title={long}>
      <span className={s.dot} aria-hidden="true" />
      <span className={s.pillLong}>{long}</span>
      <span className={s.pillShort} aria-hidden="true">{short}</span>
      {ok && a && a.ok ? <span className={`${s.pillPrice} num`}>SPYX {usdN(BigInt(a.priceNano) / 1000n, 2)}</span> : null}
    </p>
  );
}
