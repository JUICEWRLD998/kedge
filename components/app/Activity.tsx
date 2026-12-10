'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { Skeleton } from '@/components/ds/skeleton';
import { cn } from '@/lib/utils';
import { dayLabel } from '@/lib/app/fmt';
import type { PaperEvent } from '@/lib/app/types';
import { usePaper } from './store';
import { Panel, PageHead } from './ui';
import { EventRow } from './EventRow';

const FILTERS: { id: string; label: string; kinds: PaperEvent['kind'][] | null }[] = [
  { id: 'all', label: 'All', kinds: null },
  { id: 'trades', label: 'Trades', kinds: ['buy', 'sell'] },
  { id: 'loans', label: 'Loans', kinds: ['borrow', 'add_collateral', 'release'] },
  { id: 'earn', label: 'Earn', kinds: ['earn_deposit', 'earn_withdraw'] },
  { id: 'repay', label: 'Repayments', kinds: ['repay'] },
  { id: 'sales', label: 'Liquidations', kinds: ['sale'] },
  { id: 'refused', label: 'Refused', kinds: ['refused'] },
];

export function Activity() {
  const { data, status, create } = usePaper();
  const [f, setF] = useState('all');
  const [opening, setOpening] = useState(false);

  if (status === 'none') {
    return (
      <div className="max-w-2xl">
        <PageHead title="Activity" sub="Every trade, loan, Earn Pool move, and refusal recorded on your account." />
        <Panel className="p-6">
          <p className="text-base font-medium">No paper account yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Open a paper portfolio to start trading, borrowing, and seeing live receipts here.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={opening} onClick={async () => {
              setOpening(true);
              const r = await create(5000, 'balanced');
              setOpening(false);
              if (!r.ok) toast.error(r.message);
            }}>{opening ? 'Opening…' : 'Open $5,000 portfolio'}{!opening && <ArrowRight className="size-4" />}</Button>
            <Button asChild variant="secondary"><Link href="/">Go to Home</Link></Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (!data) return (
    <div aria-busy><Skeleton className="mb-6 h-8 w-40" /><div className="mb-4 flex gap-1.5">{[56, 64, 96, 56, 72].map(w => <Skeleton key={w} className="h-8 rounded-full" style={{ width: w }} />)}</div><Skeleton className="h-[360px] rounded-xl" /></div>
  );
  const kinds = FILTERS.find(x => x.id === f)!.kinds;
  const rows = data.events.filter(e => !kinds || kinds.includes(e.kind));
  const groups: { day: string; items: PaperEvent[] }[] = [];
  for (const e of rows) {
    const d = dayLabel(e.createdAt);
    if (groups.at(-1)?.day !== d) groups.push({ day: d, items: [] });
    groups.at(-1)!.items.push(e);
  }
  return (
    <div>
      <PageHead title="Activity" sub="Every trade, loan, Earn deposit, and refusal recorded on your account." />
      <div role="tablist" aria-label="Filter" className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {FILTERS.map(x => (
          <button key={x.id} role="tab" aria-selected={f === x.id} onClick={() => setF(x.id)}
            className={cn('h-8 shrink-0 rounded-full border px-3.5 text-sm text-muted-foreground transition-colors hover:text-foreground', f === x.id && 'border-foreground/20 bg-subtle text-foreground')}>{x.label}</button>
        ))}
      </div>
      <Panel>
        {groups.length ? groups.map(g => (
          <div key={g.day}>
            <h2 className="sticky top-14 z-10 border-b bg-card/95 px-5 py-2 text-xs font-medium text-muted-foreground backdrop-blur">{g.day}</h2>
            <ul className="divide-y px-5">{g.items.map(e => <EventRow key={e.id} e={e} />)}</ul>
          </div>
        )) : <p className="px-5 py-16 text-center text-sm text-muted-foreground">Nothing here yet.</p>}
      </Panel>
    </div>
  );
}
