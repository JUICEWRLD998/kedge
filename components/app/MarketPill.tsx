'use client';
import NumberFlow from '@number-flow/react';
import { usePaper } from './store';
import { nano } from '@/lib/app/fmt';
import { cn } from '@/lib/utils';

/** NYSE state and the live SPYX price, in every screen's top bar. Compact & single-line on 375px mobile. */
export function MarketPill() {
  const { anchor } = usePaper();
  if (!anchor) return <span className="h-8 w-36 animate-pulse rounded-full bg-subtle sm:w-44" aria-hidden />;
  const open = anchor.marketState === 'open';
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border bg-card px-2.5 text-xs sm:gap-2.5 sm:pr-3">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <span className={cn('relative size-1.5 shrink-0 rounded-full', open ? 'bg-good' : 'bg-muted-foreground/70')} aria-hidden />
        <span className="hidden sm:inline">NYSE </span>
        <span className="capitalize sm:normal-case">{open ? 'open' : 'closed'}</span>
      </span>
      <span className="h-3.5 w-px bg-border" aria-hidden />
      {anchor.ok && anchor.priceNano ? (
        <span className="flex items-center gap-1 sm:gap-1.5">
          <span className="hidden text-muted-foreground sm:inline">SPYX</span>
          <NumberFlow className="tnum font-medium" value={nano(anchor.priceNano)} format={{ style: 'currency', currency: 'USD' }} />
        </span>
      ) : (
        <span className="font-medium text-warn">Paused</span>
      )}
    </div>
  );
}
