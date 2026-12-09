'use client';
import Link from 'next/link';
import NumberFlow from '@number-flow/react';
import { ArrowDownToLine, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ds/button';
import { Skeleton } from '@/components/ds/skeleton';
import { micro, nano, shares, usdFloor, liveDebtMicro } from '@/lib/app/fmt';
import { usePaper, useNow } from './store';
import { Panel, PanelHead, Notice } from './ui';
import { PriceChart } from './PriceChart';
import { whyPrice } from '@/lib/app/coach';
import { LoanCard } from './LoanCard';
import { EventRow } from './EventRow';

export function Home() {
  const { data, readAt } = usePaper();
  const now = useNow();
  if (!data) return <HomeSkeleton />;
  const price = data.anchor.ok && data.anchor.priceNano ? nano(data.anchor.priceNano) : null;
  const open = data.loans.filter(l => l.status === 'open' || l.status === 'liquidating');
  const freeShares = shares(data.account.sharesUnits);
  const allShares = freeShares + shares(data.account.pledgedUnits);
  const owed = open.reduce((t, l) => t + liveDebtMicro(l.principalMicro, l.interestMicro, l.aprBps, readAt, now, true).debt, 0) / 1e6;
  const cash = micro(data.account.cashMicro);
  const holdings = price ? allShares * price : 0;
  const net = holdings + cash - owed;
  const closed = data.anchor.marketState !== 'open';
  const limitBps = closed ? data.limits.maxLtvClosedBps : data.limits.maxLtvOpenBps;
  const power = price ? (freeShares * price * limitBps) / 10_000 : 0;

  return (
    <div className="grid gap-4 lg:gap-5">
      {data.pricingPaused && <Notice>Pricing is paused while sources disagree or go stale. New loans and sales wait; repaying still works.</Notice>}
      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr] lg:gap-5">
        <Panel className="relative overflow-hidden">
          <div className="hairline-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" aria-hidden />
          <div className="relative p-5 sm:p-6">
            <p className="text-sm text-muted-foreground">Net worth</p>
            <NumberFlow className="mt-1 text-3xl font-semibold tracking-tight tnum sm:text-[2.75rem]" value={net} format={{ style: 'currency', currency: 'USD' }} />
            <dl className="mt-6 grid grid-cols-3 gap-4 border-t pt-4">
              <div><dt className="text-xs text-muted-foreground">Shares</dt><dd className="mt-1 text-base font-medium tnum">{usdFloor(holdings)}</dd><dd className="text-xs text-muted-foreground tnum">{allShares.toFixed(4)} SPYX</dd></div>
              <div><dt className="text-xs text-muted-foreground">Cash</dt><dd className="mt-1 text-base font-medium tnum">{usdFloor(cash)}</dd><dd className="text-xs text-muted-foreground">Paper USDC</dd></div>
              <div><dt className="text-xs text-muted-foreground">You owe</dt><dd className="mt-1 text-base font-medium tnum">{usdFloor(owed)}</dd><dd className="text-xs text-muted-foreground">{open.length} open loan{open.length === 1 ? '' : 's'}</dd></div>
            </dl>
          </div>
        </Panel>
        <Panel className="flex flex-col p-5 sm:p-6">
          <p className="text-sm text-muted-foreground">You can borrow now</p>
          <NumberFlow className="mt-1 text-3xl font-semibold tracking-tight text-primary tnum" value={Math.floor(power * 100) / 100} format={{ style: 'currency', currency: 'USD' }} />
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {freeShares > 0 ? <>{limitBps / 100}% of your {freeShares.toFixed(4)} free SPYX, because NYSE is {closed ? 'closed' : 'open'}.</> : 'Every share is pledged. Repay a loan to free some.'}
          </p>
          {power > 0 ? (
            <Button asChild size="lg" className="mt-6 h-11 w-full text-base active:scale-[0.98]">
              <Link href="/borrow"><ArrowDownToLine className="size-4" />Borrow</Link>
            </Button>
          ) : open[0] ? (
            <Button asChild size="lg" variant="secondary" className="mt-6 h-11 w-full text-base">
              <Link href={`/loans/${open[0].id}`}>Manage your loan<ArrowRight className="size-4" /></Link>
            </Button>
          ) : null}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr] lg:gap-5">
        <Panel className="pb-2"><PriceChart live={price} /><p className="border-t px-5 py-3 text-xs leading-relaxed text-muted-foreground"><span className="text-foreground">Why this price.</span> {whyPrice(data.anchor)}</p></Panel>
        <Panel>
          <PanelHead title="Loans" sub={open.length ? `${open.length} open` : undefined} />
          <div className="grid gap-2.5 p-4 pt-3">
            {open.length ? open.map(l => <LoanCard key={l.id} loan={l} />) : (
              <div className="rounded-lg border border-dashed px-4 py-8 text-center">
                <p className="text-base font-medium">No open loans</p>
                <p className="mx-auto mt-1 max-w-[30ch] text-sm text-muted-foreground">Borrow against your shares and the loan shows up here, live.</p>
              </div>
            )}
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHead title="Recent activity" action={<Link href="/activity" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">All activity<ArrowRight className="size-3.5" /></Link>} />
        <ul className="divide-y px-5 pb-1">{data.events.slice(0, 5).map(e => <EventRow key={e.id} e={e} dense />)}</ul>
      </Panel>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="grid gap-5" aria-busy>
      <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]"><Skeleton className="h-[190px] rounded-xl" /><Skeleton className="h-[190px] rounded-xl" /></div>
      <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]"><Skeleton className="h-[270px] rounded-xl" /><Skeleton className="h-[270px] rounded-xl" /></div>
    </div>
  );
}
