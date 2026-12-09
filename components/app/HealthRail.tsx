'use client';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { Health } from '@/lib/app/types';

const SCALE = 9000; // the rail runs 0-90% LTV

/**
 * The loan's position against its two lines: the borrowing limit and the sale line. The marker is the one thing that moves.
 * Zones are tinted, not coloured in full, so the marker and the numbers stay the loudest things on screen.
 */
export function HealthRail({ ltvBps, maxLtvBps, liqBps, size = 'md', showLabels = true, enter = false }: {
  ltvBps: number; maxLtvBps: number; liqBps: number; size?: 'sm' | 'md' | 'lg'; showLabels?: boolean; enter?: boolean;
}) {
  const at = (bps: number) => `${Math.min(100, (bps / SCALE) * 100)}%`;
  const pos = Math.min(1, Math.max(0, ltvBps / SCALE));
  const tone = ltvBps >= liqBps ? 'bg-bad' : ltvBps >= maxLtvBps ? 'bg-warn' : 'bg-good';
  const h = size === 'lg' ? 'h-2.5' : size === 'sm' ? 'h-1.5' : 'h-2';
  return (
    <div className="w-full">
      <div className={cn('relative w-full overflow-hidden rounded-full bg-subtle', h)}>
        <div className="absolute inset-y-0 bg-warn/15" style={{ left: at(maxLtvBps), width: `calc(${at(liqBps)} - ${at(maxLtvBps)})` }} />
        <div className="absolute inset-y-0 bg-bad/20" style={{ left: at(liqBps), width: `calc(100% - ${at(liqBps)})` }} />
        <motion.div className={cn('absolute inset-y-0 left-0 w-full origin-left rounded-full', tone)} initial={enter ? { scaleX: 0 } : false}
          animate={{ scaleX: pos }} transition={{ type: 'spring', duration: 0.6, bounce: 0, delay: enter ? 0.25 : 0 }} style={{ opacity: 0.9 }} />
      </div>
      <div className="relative h-0" aria-hidden>
        <span className="absolute -top-3.5 h-4 w-px bg-foreground/45" style={{ left: at(maxLtvBps) }} />
        <span className="absolute -top-3.5 h-4 w-px bg-bad" style={{ left: at(liqBps) }} />
      </div>
      {showLabels && (
        <div className="relative mt-2 h-4 text-2xs text-muted-foreground tnum">
          <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: at(maxLtvBps) }}>Limit {maxLtvBps / 100}%</span>
          <span className="absolute -translate-x-1/2 whitespace-nowrap text-bad" style={{ left: at(liqBps) }}>Sale {liqBps / 100}%</span>
        </div>
      )}
    </div>
  );
}

const HEALTH: Record<Health, { label: string; cls: string }> = {
  healthy: { label: 'Healthy', cls: 'bg-good-soft text-good' },
  watch: { label: 'Over limit', cls: 'bg-warn-soft text-warn' },
  liquidatable: { label: 'At sale line', cls: 'bg-bad-soft text-bad' },
};
export function HealthBadge({ health }: { health: Health }) {
  const h = HEALTH[health];
  return <span className={cn('inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium', h.cls)}><span className="size-1.5 rounded-full bg-current" aria-hidden />{h.label}</span>;
}
