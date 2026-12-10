'use client';
import Link from 'next/link';
import NumberFlow from '@number-flow/react';
import { ChevronRight } from 'lucide-react';
import type { PaperLoan } from '@/lib/app/types';
import { liveDebtMicro, nano, shares } from '@/lib/app/fmt';
import { HealthBadge, HealthRail } from './HealthRail';
import { useNow, usePaper } from './store';
import { coachLine } from '@/lib/app/coach';

export function LoanCard({ loan }: { loan: PaperLoan }) {
  const { readAt, data } = usePaper();
  const now = useNow();
  const sym = loan.symbol ?? 'SPYX';
  const anchorNano = data?.anchors?.[sym]?.priceNano ?? data?.anchor.priceNano ?? null;
  const live = liveDebtMicro(loan.principalMicro, loan.interestMicro, loan.aprBps, readAt, now, loan.status === 'open');
  return (
    <Link href={`/loans/${loan.id}`} className="group block rounded-lg border bg-raised/40 p-4 transition-colors hover:border-foreground/15 hover:bg-raised">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-xs text-muted-foreground">You owe</p>
            <span className="rounded bg-subtle px-1.5 py-0.5 text-2xs font-medium text-foreground">{sym}</span>
          </div>
          <NumberFlow className="mt-0.5 text-xl font-semibold tracking-tight tnum" value={live.debt / 1e6} format={{ style: 'currency', currency: 'USD', minimumFractionDigits: 6, maximumFractionDigits: 6 }} />
        </div>
        <div className="flex items-center gap-1.5"><HealthBadge health={loan.health} /><ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" /></div>
      </div>
      <div className="mt-4"><HealthRail ltvBps={loan.ltvBps} maxLtvBps={loan.maxLtvBps} liqBps={loan.liqThresholdBps} size="sm" showLabels={false} /></div>
      {loan.status === 'open' && <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{coachLine(loan, anchorNano)}</p>}
      <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground tnum">
        <span>{shares(loan.sharesUnits).toFixed(4)} {sym} held</span>
        <span>LTV <span className="text-foreground">{(loan.ltvBps / 100).toFixed(1)}%</span></span>
        {loan.saleLineNano && <span>Sells below <span className="text-foreground">${nano(loan.saleLineNano).toFixed(2)}</span></span>}
      </div>
    </Link>
  );
}
