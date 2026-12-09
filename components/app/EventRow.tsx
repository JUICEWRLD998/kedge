import { ArrowDownLeft, ArrowUpRight, Ban, Gavel, Layers, Sparkles, Unlock } from 'lucide-react';
import type { PaperEvent } from '@/lib/app/types';
import { micro, nano, sharesText, usd, dateTime } from '@/lib/app/fmt';
import { cn } from '@/lib/utils';

export function describe(e: PaperEvent): { title: string; sub: string; amount?: string; tone?: 'in' | 'out' | 'bad'; icon: typeof Sparkles } {
  const d = e.detail ?? {};
  switch (e.kind) {
    case 'account_open': return { title: 'Paper account opened', sub: `${sharesText(e.sharesUnits ?? '0')} at ${usd(nano(e.anchorNano))}`, icon: Sparkles };
    case 'borrow': return { title: 'Borrowed', sub: `${sharesText(e.sharesUnits ?? '0')} pledged`, amount: `+${usd(micro(e.amountMicro))}`, tone: 'in', icon: ArrowDownLeft };
    case 'repay': return { title: 'Repaid', sub: `Interest ${usd(micro(d.interestMicro), 6)} · principal ${usd(micro(d.principalMicro))}`, amount: `−${usd(micro(e.amountMicro), 6)}`, tone: 'out', icon: ArrowUpRight };
    case 'add_collateral': return { title: 'Added collateral', sub: `${sharesText(e.sharesUnits ?? '0')} pledged`, icon: Layers };
    case 'sale': return {
      title: 'Sold at the sale line',
      sub: `${sharesText(e.sharesUnits ?? '0')} at ${usd(nano(d.executionPriceNano))} · ${d.source === 'gateway-quote' ? 'priced by a live True Markets quote' : 'estimated price'}`,
      amount: usd(micro(e.amountMicro)), tone: 'bad', icon: Gavel,
    };
    case 'release': return { title: 'Shares released', sub: `${sharesText(e.sharesUnits ?? '0')} back to you`, icon: Unlock };
    case 'refused': return { title: 'Refused', sub: String(d.message ?? ''), icon: Ban, tone: 'bad' };
  }
}

export function EventRow({ e, dense = false }: { e: PaperEvent; dense?: boolean }) {
  const x = describe(e);
  return (
    <li className={cn('flex items-start gap-3', dense ? 'py-2.5' : 'py-3.5')}>
      <span className={cn('mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border bg-raised',
        x.tone === 'in' && 'text-good', x.tone === 'bad' && 'text-bad', !x.tone && 'text-muted-foreground', x.tone === 'out' && 'text-foreground')}>
        <x.icon className="size-3.5" strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-medium">{x.title}</p>
        <p className={cn('mt-0.5 text-sm text-muted-foreground', e.kind === 'refused' ? 'line-clamp-3' : 'truncate')}>{x.sub}</p>
      </div>
      <div className="shrink-0 text-right">
        {x.amount && <p className={cn('text-base font-medium tnum', x.tone === 'in' && 'text-good')}>{x.amount}</p>}
        <p className="mt-0.5 text-xs text-muted-foreground tnum">{dateTime(e.createdAt)}</p>
      </div>
    </li>
  );
}
