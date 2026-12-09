'use client';
import NumberFlow from '@number-flow/react';
import { usePaper } from './store';
import { nano } from '@/lib/app/fmt';
import { cn } from '@/lib/utils';

/** NYSE state and the live SPYX price, in every screen's top bar. Paused pricing is shown, never hidden. */
export function MarketPill() {
  const { anchor } = usePaper();
  if (!anchor) return <span className="h-8 w-44 animate-pulse rounded-full bg-subtle" aria-hidden />;
  const open = anchor.marketState === 'open';
  return (
    <div className="flex h-8 items-center gap-2.5 rounded-full border bg-card pl-2.5 pr-3 text-xs">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <span className={cn('relative size-1.5 rounded-full', open ? 'bg-good' : 'bg-muted-foreground/70')} aria-hidden />
        NYSE {open ? 'open' : 'closed'}
      </span>
      <span className="h-3.5 w-px bg-border" aria-hidden />
      {anchor.ok && anchor.priceNano ? (
        <span className="flex items-center gap-1.5">
          <span className="text-muted-foreground">SPYX</span>
          <NumberFlow className="tnum font-medium" value={nano(anchor.priceNano)} format={{ style: 'currency', currency: 'USD' }} />
        </span>
      ) : (
        <span className="font-medium text-warn">Pricing paused</span>
      )}
    </div>
  );
}
