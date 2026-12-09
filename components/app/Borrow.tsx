'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Layers } from 'lucide-react';
import NumberFlow from '@number-flow/react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { Slider } from '@/components/ds/slider';
import { Skeleton } from '@/components/ds/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ds/dialog';
import { cn } from '@/lib/utils';
import { nano, shares, usd, usdFloor } from '@/lib/app/fmt';
import { usePaper } from './store';
import { Panel, PageHead, Notice } from './ui';
import { HealthRail } from './HealthRail';

const QUICK = [0.25, 0.5, 0.75, 1] as const;

export function Borrow() {
  const { data, borrow } = usePaper();
  const router = useRouter();
  const [raw, setRaw] = useState('');
  // Ask Kedge can draft a loan: /borrow?amount=800 fills the amount, nothing more. The user still reviews and confirms here.
  useEffect(() => { const a = new URLSearchParams(location.search).get('amount'); if (a && /^\d+(\.\d{1,2})?$/.test(a)) setRaw(a); }, []);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const t = useMemo(() => {
    if (!data) return null;
    const price = data.anchor.ok && data.anchor.priceNano ? nano(data.anchor.priceNano) : 0;
    const free = shares(data.account.sharesUnits);
    const closed = data.anchor.marketState !== 'open';
    const limitBps = closed ? data.limits.maxLtvClosedBps : data.limits.maxLtvOpenBps;
    const value = free * price;
    const max = Math.floor(((value * limitBps) / 10_000) * 100) / 100;
    return { price, free, closed, limitBps, value, max, liq: data.limits.liqLtvBps, apr: data.limits.aprBps };
  }, [data]);

  if (!data || !t) return (
    <div aria-busy><Skeleton className="mb-6 h-8 w-40" /><div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]"><Skeleton className="h-[430px] rounded-xl" /><Skeleton className="h-[430px] rounded-xl" /></div></div>
  );

  const amt = Math.max(0, Number(raw.replace(/[^0-9.]/g, '')) || 0);
  const ltvBps = t.value > 0 ? Math.ceil((amt / t.value) * 10_000) : 0;
  const daily = (amt * t.apr) / 10_000 / 365;
  const saleLine = t.free > 0 ? amt / ((t.liq / 10_000) * t.free) : 0;
  const drop = t.price > 0 ? (1 - saleLine / t.price) * 100 : 0;
  const over = amt > t.max;
  const min = Number(data.limits.minLoanMicro) / 1e6;
  const ok = amt >= min && !over && !data.pricingPaused && t.free > 0;

  const set = (x: number) => { setRefusal(null); setRaw(x ? x.toFixed(2) : ''); };
  const submit = async () => {
    setBusy(true); setRefusal(null);
    const r = await borrow(amt.toFixed(2));
    setBusy(false);
    if (!r.ok) { setConfirm(false); setRefusal(r.message); return; }
    toast.success(`${usd(amt)} borrowed`, { description: 'Paper USDC is in your account.' });
    router.push(`/loans/${String(r.loanId)}`);
  };

  if (t.free <= 0) {
    const first = data.loans.find(l => l.status === 'open');
    return (
      <div>
        <PageHead title="Borrow" sub="Pledge your SPYX, get paper USDC now, repay any time." />
        <Panel className="flex flex-col items-start gap-4 p-6 sm:p-8">
          <div className="grid size-10 place-items-center rounded-lg border bg-raised"><Layers className="size-4 text-muted-foreground" /></div>
          <div>
            <h2 className="text-lg font-medium">Every share is already pledged</h2>
            <p className="mt-1 max-w-[52ch] text-base text-muted-foreground">Kedge lends against free shares only. Repay a loan to release its shares, then borrow again.</p>
          </div>
          {first && <Button asChild variant="secondary"><Link href={`/loans/${first.id}`}>Go to your loan</Link></Button>}
        </Panel>
      </div>
    );
  }

  return (
    <div>
      <PageHead title="Borrow" sub="Pledge your SPYX, get paper USDC now, repay any time." />
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr] lg:gap-5">
        <Panel className="p-5 sm:p-7">
          <label htmlFor="amount" className="text-sm text-muted-foreground">Amount</label>
          <div className={cn('mt-2 flex items-baseline gap-1 border-b pb-3 transition-colors focus-within:border-primary/60', over && 'border-bad/60')}>
            <span className="text-3xl font-semibold text-muted-foreground">$</span>
            <input id="amount" inputMode="decimal" autoComplete="off" placeholder="0.00" value={raw}
              onChange={e => { setRefusal(null); setRaw(e.target.value.replace(/[^0-9.]/g, '')); }}
              className="w-full min-w-0 bg-transparent text-3xl font-semibold tracking-tight outline-none tnum placeholder:text-muted-foreground/40 sm:text-[2.75rem]" />
          </div>
          <p className={cn('mt-2 text-sm tnum', over ? 'text-bad' : 'text-muted-foreground')}>
            {over ? `Over your limit of ${usdFloor(t.max)}` : `Up to ${usdFloor(t.max)} · ${t.limitBps / 100}% while NYSE is ${t.closed ? 'closed' : 'open'}`}
          </p>
          <div className="mt-6">
            <Slider value={[Math.min(amt, t.max)]} max={Math.max(t.max, 0.01)} step={1} onValueChange={v => set(v[0])} aria-label="Amount" disabled={t.max <= 0} />
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {QUICK.map(q => (
              <button key={q} onClick={() => set(Math.floor(t.max * q * 100) / 100)} disabled={t.max <= 0}
                className="h-9 rounded-md border bg-background text-sm font-medium text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground disabled:opacity-40">
                {q === 1 ? 'Max' : `${q * 100}%`}
              </button>
            ))}
          </div>
          <div className="mt-6 grid gap-3">
            {data.pricingPaused && <Notice>Pricing is paused, so new loans wait. This clears when the price sources agree again.</Notice>}
            {refusal && <Notice tone="bad">{refusal}</Notice>}
          </div>
          <Button size="lg" className="mt-6 h-12 w-full text-base active:scale-[0.98]" disabled={!ok} onClick={() => setConfirm(true)}>
            {amt > 0 ? `Review ${usd(amt)} loan` : 'Enter an amount'}
          </Button>
        </Panel>

        <Panel className="p-5 sm:p-6">
          <h2 className="text-base font-medium">Your terms</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Live, from the same rules the loan runs on.</p>
          <div className="mt-6"><HealthRail ltvBps={ltvBps} maxLtvBps={t.limitBps} liqBps={t.liq} size="lg" /></div>
          <dl className="mt-6 divide-y text-sm">
            <Row k="Loan to value" v={<NumberFlow value={ltvBps / 100} suffix="%" format={{ maximumFractionDigits: 1 }} className="tnum" />} />
            <Row k="Interest" v={`${t.apr / 100}% a year`} />
            <Row k="Cost per day" v={<NumberFlow value={daily} format={{ style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 4 }} className="tnum" />} />
            <Row k="Shares pledged" v={`${t.free.toFixed(4)} SPYX`} />
            <Row k="Sale line" v={amt > 0 ? <span className="tnum">{usd(saleLine)} <span className="text-muted-foreground">({drop > 0 ? '−' : ''}{Math.abs(drop).toFixed(1)}%)</span></span> : '—'}
              hint="If SPYX falls to this price, Kedge sells just enough shares to bring the loan back to 50%." />
          </dl>
        </Panel>
      </div>

      <Dialog open={confirm} onOpenChange={o => !busy && setConfirm(o)}>
        <DialogContent className="sm:max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:translate-y-0 max-sm:max-w-full max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <DialogHeader>
            <DialogTitle>Borrow {usd(amt)}</DialogTitle>
            <DialogDescription>Paper USDC lands in your account right away. Your shares stay pledged until you repay.</DialogDescription>
          </DialogHeader>
          <dl className="divide-y rounded-lg border text-sm">
            <Row k="You receive" v={usd(amt)} pad />
            <Row k="Pledged" v={`${t.free.toFixed(4)} SPYX`} pad />
            <Row k="Interest" v={`${t.apr / 100}% a year, by the second`} pad />
            <Row k="Sale line" v={`${usd(saleLine)} per SPYX`} pad />
          </dl>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>Cancel</Button>
            <Button onClick={submit} disabled={busy} className="active:scale-[0.98]">{busy ? 'Borrowing…' : 'Confirm loan'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ k, v, hint, pad }: { k: string; v: React.ReactNode; hint?: string; pad?: boolean }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 py-3', pad && 'px-4')}>
      <dt className="text-muted-foreground">{k}{hint && <span className="mt-0.5 block max-w-[34ch] text-xs leading-relaxed text-muted-foreground/80">{hint}</span>}</dt>
      <dd className="text-right font-medium tnum">{v}</dd>
    </div>
  );
}
