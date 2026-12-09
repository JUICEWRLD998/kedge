'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { Skeleton } from '@/components/ds/skeleton';
import { cn } from '@/lib/utils';
import { micro, sharesText, usd } from '@/lib/app/fmt';
import { monthsWithActivity, summarize } from '@/lib/app/statement';
import { usePaper } from './store';
import Link from 'next/link';
import { Notice, PageHead, Panel, Stat } from './ui';

const label = (m: string) => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function Statements() {
  const { data, status } = usePaper();
  const [pick, setPick] = useState<string | null>(null);
  if (status === 'none') return <Notice tone="info">Open a paper account first. <Link href="/" className="font-medium underline">Go to Home</Link></Notice>;
  if (!data) return <div aria-busy><Skeleton className="mb-6 h-8 w-40" /><Skeleton className="h-[320px] rounded-xl" /></div>;
  const months = monthsWithActivity(data.events);
  const month = pick ?? months[0];
  const s = month ? summarize(data.events, month) : null;
  const capped = data.events.length >= 100;
  return (
    <div>
      <PageHead title="Statements" sub="A monthly summary of your paper account, and every event as a spreadsheet."
        action={<a href="/api/paper/export" download className="inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors hover:bg-subtle"><Download className="size-4" />Download all (CSV)</a>} />
      {!s ? <Panel><p className="px-5 py-16 text-center text-sm text-muted-foreground">No activity yet.</p></Panel> : (
        <>
          <div role="tablist" aria-label="Month" className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {months.map(m => (
              <button key={m} role="tab" aria-selected={m === month} onClick={() => setPick(m)}
                className={cn('h-8 shrink-0 rounded-full border px-3.5 text-sm text-muted-foreground transition-colors hover:text-foreground', m === month && 'border-foreground/20 bg-subtle text-foreground')}>{label(m)}</button>
            ))}
          </div>
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
              <h2 className="text-base font-medium">{label(month)}</h2>
              <a href={`/api/paper/export?month=${month}`} download className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-subtle hover:text-foreground"><Download className="size-3.5" />This month (CSV)</a>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-6 p-5 sm:grid-cols-3">
              <Stat label="Borrowed" value={usd(micro(s.borrowedMicro.toString()))} sub={`${s.borrows} ${s.borrows === 1 ? 'loan' : 'loans'}`} />
              <Stat label="Repaid" value={usd(micro(s.repaidMicro.toString()), 2)} sub={`${s.repayments} ${s.repayments === 1 ? 'payment' : 'payments'}`} />
              <Stat label="Interest paid" value={usd(micro(s.interestMicro.toString()), 6)} sub="included in repaid" />
              <Stat label="Sold at the sale line" value={sharesText(s.soldUnits.toString())} sub={`${s.sales} ${s.sales === 1 ? 'sale' : 'sales'} · ${usd(micro(s.saleProceedsMicro.toString()))}`} />
              <Stat label="Refused by Kedge" value={String(s.refusals)} sub="requests it would not do" />
              <Stat label="Events" value={String(s.events)} />
            </dl>
          </Panel>
          {capped && <p className="mt-3 text-xs text-muted-foreground">The app shows your latest 100 events. The CSV has all of them.</p>}
        </>
      )}
    </div>
  );
}
