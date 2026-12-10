'use client';
import Link from 'next/link';
import NumberFlow from '@number-flow/react';
import { ArrowDownToLine, ArrowRight, TrendingUp, PiggyBank } from 'lucide-react';
import { Button } from '@/components/ds/button';
import { Skeleton } from '@/components/ds/skeleton';
import { micro, nano, shares, usd, usdFloor, liveDebtMicro } from '@/lib/app/fmt';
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

  const spyxPrice = data.anchor.ok && data.anchor.priceNano ? nano(data.anchor.priceNano) : null;
  const open = data.loans.filter(l => l.status === 'open' || l.status === 'liquidating');
  const holdingsList = data.holdings ?? [];

  const holdingsVal = holdingsList.length
    ? holdingsList.reduce((t, h) => t + micro(h.freeValueMicro) + micro(h.pledgedValueMicro), 0)
    : (spyxPrice ? (shares(data.account.sharesUnits) + shares(data.account.pledgedUnits)) * spyxPrice : 0);

  const earnVal = micro(data.account.earnDepositedMicro ?? '0');
  const owed = open.reduce((t, l) => t + liveDebtMicro(l.principalMicro, l.interestMicro, l.aprBps, readAt, now, true).debt, 0) / 1e6;
  const cash = micro(data.account.cashMicro);
  const net = holdingsVal + cash + earnVal - owed;
  const closed = data.anchor.marketState !== 'open';

  const power = holdingsList.length
    ? holdingsList.reduce((t, h) => t + micro(h.borrowPowerMicro), 0)
    : (spyxPrice ? (shares(data.account.sharesUnits) * spyxPrice * (closed ? data.limits.maxLtvClosedBps : data.limits.maxLtvOpenBps)) / 10_000 : 0);

  const eligibleCount = holdingsList.filter(h => h.creditEligible && shares(h.freeUnits) > 0).length;

  return (
    <div className="grid gap-4 lg:gap-5">
      {data.pricingPaused && <Notice>Pricing is paused while sources disagree or go stale. New loans and sales wait; repaying still works.</Notice>}

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr] lg:gap-5">
        <Panel className="relative overflow-hidden">
          <div className="hairline-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" aria-hidden />
          <div className="relative p-5 sm:p-6">
            <p className="text-sm text-muted-foreground">Net worth</p>
            <NumberFlow className="mt-1 text-3xl font-semibold tracking-tight tnum sm:text-[2.75rem]" value={net} format={{ style: 'currency', currency: 'USD' }} />
            <dl className="mt-6 grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-4">
              <div><dt className="text-xs text-muted-foreground">Stocks</dt><dd className="mt-1 text-base font-medium tnum">{usdFloor(holdingsVal)}</dd><dd className="text-xs text-muted-foreground">{holdingsList.length || 1} asset{holdingsList.length === 1 ? '' : 's'}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Cash</dt><dd className="mt-1 text-base font-medium tnum">{usdFloor(cash)}</dd><dd className="text-xs text-muted-foreground">Paper USDC</dd></div>
              <div><dt className="text-xs text-muted-foreground">Earn Pool</dt><dd className="mt-1 text-base font-medium tnum">{usdFloor(earnVal)}</dd><dd className="text-xs text-muted-foreground">{data.pool ? `${(data.pool.liveSaverApyBps / 100).toFixed(2)}% APY` : 'Yield'}</dd></div>
              <div><dt className="text-xs text-muted-foreground">You owe</dt><dd className="mt-1 text-base font-medium tnum">{usdFloor(owed)}</dd><dd className="text-xs text-muted-foreground">{open.length} open loan{open.length === 1 ? '' : 's'}</dd></div>
            </dl>
          </div>
        </Panel>

        <Panel className="flex flex-col justify-between p-5 sm:p-6">
          <div>
            <p className="text-sm text-muted-foreground">Unified borrowing power</p>
            <NumberFlow className="mt-1 text-3xl font-semibold tracking-tight text-primary tnum" value={Math.floor(power * 100) / 100} format={{ style: 'currency', currency: 'USD' }} />
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {power > 0
                ? <>Across {eligibleCount || 1} credit-eligible holding{eligibleCount === 1 ? '' : 's'} while NYSE is {closed ? 'closed' : 'open'}.</>
                : 'Buy credit-eligible stocks in Markets or repay a loan to unlock borrowing power.'}
            </p>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button asChild size="lg" className="h-11 text-sm active:scale-[0.98]">
              <Link href={power > 0 ? '/borrow' : '/markets'}>
                {power > 0 ? <><ArrowDownToLine className="size-4" />Borrow</> : <><TrendingUp className="size-4" />Buy stocks</>}
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary" className="h-11 text-sm">
              <Link href={power > 0 ? '/markets' : '/earn'}>
                {power > 0 ? <><TrendingUp className="size-4" />Markets</> : <><PiggyBank className="size-4" />Earn</>}
              </Link>
            </Button>
          </div>
        </Panel>
      </div>

      {/* Multi-asset portfolio holdings */}
      <Panel>
        <PanelHead
          title="Your portfolio"
          sub={holdingsList.length ? `${holdingsList.length} position${holdingsList.length === 1 ? '' : 's'} · live anchored prices` : 'No shares yet'}
          action={<Link href="/markets" className="flex items-center gap-1 text-sm text-primary hover:underline">Buy stocks<ArrowRight className="size-3.5" /></Link>}
        />
        {holdingsList.length ? (
          <div className="divide-y px-5 pb-2">
            {holdingsList.map(h => {
              const free = shares(h.freeUnits);
              const pledged = shares(h.pledgedUnits);
              const totalVal = micro(h.freeValueMicro) + micro(h.pledgedValueMicro);
              const bp = micro(h.borrowPowerMicro);
              return (
                <div key={h.symbol} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-semibold">{h.symbol}</span>
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-2xs text-muted-foreground">{h.tierLabel}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground tnum">
                      {free.toFixed(4)} free{pledged > 0 ? ` · ${pledged.toFixed(4)} pledged` : ''}{h.priceNano ? ` · ${usd(nano(h.priceNano))}/sh` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-base font-medium tnum">{usd(totalVal)}</p>
                      <p className="text-xs text-muted-foreground tnum">
                        {h.creditEligible && bp > 0 ? `Borrow up to ${usdFloor(bp)} (${h.maxLtvBps / 100}%)` : h.creditEligible ? 'All shares pledged' : 'Buy & hold only'}
                      </p>
                    </div>
                    {h.creditEligible && bp > 0 && (
                      <Button asChild size="sm" variant="secondary">
                        <Link href={`/borrow?symbol=${h.symbol}`}>Borrow</Link>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="px-5 py-8 text-center">
            <p className="text-sm text-muted-foreground">You are holding 100% cash ({usdFloor(cash)}). Pick stocks in Markets to unlock your credit line.</p>
            <Button asChild size="sm" className="mt-3"><Link href="/markets">Explore Markets</Link></Button>
          </div>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr] lg:gap-5">
        <Panel className="pb-2">
          <PriceChart live={spyxPrice} />
          <p className="border-t px-5 py-3 text-xs leading-relaxed text-muted-foreground"><span className="text-foreground">Why this price.</span> {whyPrice(data.anchor)}</p>
        </Panel>
        <Panel>
          <PanelHead title="Loans" sub={open.length ? `${open.length} open` : undefined} />
          <div className="grid gap-2.5 p-4 pt-3">
            {open.length ? open.map(l => <LoanCard key={l.id} loan={l} />) : (
              <div className="rounded-lg border border-dashed px-4 py-8 text-center">
                <p className="text-base font-medium">No open loans</p>
                <p className="mx-auto mt-1 max-w-[30ch] text-sm text-muted-foreground">Borrow against any eligible stock in your portfolio and watch it tick live here.</p>
              </div>
            )}
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHead title="Recent activity" action={<Link href="/activity" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">All activity<ArrowRight className="size-3.5" /></Link>} />
        <ul className="divide-y px-5 pb-1">{data.events.slice(0, 6).map(e => <EventRow key={e.id} e={e} dense />)}</ul>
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
