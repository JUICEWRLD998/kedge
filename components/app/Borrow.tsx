'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Layers, TrendingUp } from 'lucide-react';
import NumberFlow from '@number-flow/react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { Slider } from '@/components/ds/slider';
import { Skeleton } from '@/components/ds/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ds/dialog';
import { cn } from '@/lib/utils';
import { micro, nano, shares, usd, usdFloor } from '@/lib/app/fmt';
import { usePaper } from './store';
import { Panel, PageHead, Notice } from './ui';
import { HealthRail } from './HealthRail';

const QUICK = [0.25, 0.5, 0.75, 1] as const;

export function Borrow() {
  const { data, status, create, refresh, borrow } = usePaper();
  const router = useRouter();
  const [symbol, setSymbol] = useState<string>('SPYX');
  const [raw, setRaw] = useState('');
  const [pledgeMode, setPledgeMode] = useState<'smart' | 'all'>('smart');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openingAcc, setOpeningAcc] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const a = sp.get('amount');
    if (a && /^\d+(\.\d{1,2})?$/.test(a)) setRaw(a);
    const s = sp.get('symbol');
    if (s) setSymbol(s.toUpperCase());
  }, []);

  const eligibleHoldings = useMemo(() => {
    if (!data?.holdings) return [];
    return data.holdings.filter(h => h.creditEligible && shares(h.freeUnits) > 0);
  }, [data?.holdings]);

  useEffect(() => {
    if (!eligibleHoldings.length) return;
    if (!eligibleHoldings.some(h => h.symbol === symbol)) {
      setSymbol(eligibleHoldings[0].symbol);
    }
  }, [eligibleHoldings, symbol]);

  const t = useMemo(() => {
    if (!data) return null;
    const h = eligibleHoldings.find(x => x.symbol === symbol);
    const closed = data.anchor.marketState !== 'open';
    if (h) {
      const price = h.priceNano ? nano(h.priceNano) : 0;
      const free = shares(h.freeUnits);
      const limitBps = h.maxLtvBps;
      const value = free * price;
      const max = Math.floor(((value * limitBps) / 10_000) * 100) / 100;
      return {
        symbol: h.symbol, name: h.name, tierLabel: h.tierLabel,
        price, free, closed, limitBps, value, max, liq: h.liqLtvBps || 7000, apr: h.aprBps || 900,
        poolAvail: data.pool ? micro(data.pool.availableMicro) : Infinity,
      };
    }
    const price = data.anchor.ok && data.anchor.priceNano ? nano(data.anchor.priceNano) : 0;
    const free = shares(data.account.sharesUnits);
    const limitBps = closed ? data.limits.maxLtvClosedBps : data.limits.maxLtvOpenBps;
    const value = free * price;
    const max = Math.floor(((value * limitBps) / 10_000) * 100) / 100;
    return {
      symbol: 'SPYX', name: 'SPDR S&P 500 ETF', tierLabel: 'Tier 2 · Index',
      price, free, closed, limitBps, value, max, liq: data.limits.liqLtvBps, apr: data.limits.aprBps,
      poolAvail: data.pool ? micro(data.pool.availableMicro) : Infinity,
    };
  }, [data, eligibleHoldings, symbol]);

  if (status === 'none') {
    const startNow = async () => {
      setOpeningAcc(true);
      const r = await create(5000, 'balanced');
      setOpeningAcc(false);
      if (!r.ok) toast.error(r.message);
      else toast.success('Paper portfolio opened ($5,000)');
    };
    return (
      <div className="max-w-2xl">
        <PageHead title="Borrow" sub="Borrow USDC against tokenized US stocks and gold without selling them." />
        <Panel className="flex flex-col items-start gap-4 p-6 sm:p-8">
          <div className="grid size-10 place-items-center rounded-lg border bg-raised"><Layers className="size-4 text-primary" /></div>
          <div>
            <h2 className="text-lg font-semibold">Open a paper portfolio to borrow</h2>
            <p className="mt-1.5 max-w-[52ch] text-sm leading-relaxed text-muted-foreground">
              Start in one click with a balanced $5,000 sandbox portfolio (`SPYX`, `NVDAX`, `GLDX`, and USDC) at live True Markets prices — no sign-up or wallet needed.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Button onClick={startNow} disabled={openingAcc} className="h-10 active:scale-[0.98]">
              {openingAcc ? 'Opening…' : 'Start with $5,000 portfolio'}{!openingAcc && <ArrowRight className="size-4" />}
            </Button>
            <Button asChild variant="secondary" className="h-10"><Link href="/live">Use Live Wallet</Link></Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="max-w-2xl">
        <PageHead title="Borrow" sub="Choose which stock and how many shares to pledge." />
        <Notice tone="bad">Could not load your account right now. Check your connection and try again.</Notice>
        <Button variant="secondary" onClick={() => refresh()} className="mt-4">Try again</Button>
      </div>
    );
  }

  if (!data || !t) return (
    <div aria-busy><Skeleton className="mb-6 h-8 w-40" /><div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]"><Skeleton className="h-[430px] rounded-xl" /><Skeleton className="h-[430px] rounded-xl" /></div></div>
  );

  const amt = Math.max(0, Number(raw.replace(/[^0-9.]/g, '')) || 0);
  const minPledgeShares = t.price > 0 && t.limitBps > 0 && amt > 0
    ? Math.min(t.free, (amt / ((t.limitBps / 10_000) * t.price)) * 1.01)
    : t.free;
  const pledgedShares = pledgeMode === 'all' || amt <= 0 ? t.free : Math.min(t.free, Math.max(minPledgeShares, 0.0001));
  const pledgedValue = pledgedShares * t.price;
  const leftoverShares = Math.max(0, t.free - pledgedShares);

  const ltvBps = pledgedValue > 0 ? Math.ceil((amt / pledgedValue) * 10_000) : 0;
  const daily = (amt * t.apr) / 10_000 / 365;
  const saleLine = pledgedShares > 0 ? amt / ((t.liq / 10_000) * pledgedShares) : 0;
  const drop = t.price > 0 ? (1 - saleLine / t.price) * 100 : 0;
  const maxAllowed = Math.min(t.max, t.poolAvail);
  const over = amt > maxAllowed;
  const min = Number(data.limits.minLoanMicro) / 1e6;
  const ok = amt >= min && !over && !data.pricingPaused && t.free > 0 && pledgedShares > 0;

  const set = (x: number) => { setRefusal(null); setRaw(x ? x.toFixed(2) : ''); };
  const submit = async () => {
    setBusy(true); setRefusal(null);
    const sharesArg = pledgeMode === 'all' ? undefined : pledgedShares.toFixed(8);
    const r = await borrow(amt.toFixed(2), sharesArg, t.symbol);
    setBusy(false);
    if (!r.ok) { setConfirm(false); setRefusal(r.message); return; }
    toast.success(`${usd(amt)} borrowed against ${t.symbol}`, { description: 'Funded from the Kedge Earn Pool.' });
    router.push(`/loans/${String(r.loanId)}`);
  };

  if (t.free <= 0) {
    const first = data.loans.find(l => l.status === 'open');
    return (
      <div className="max-w-2xl">
        <PageHead title="Borrow" sub="Pledge any eligible stock, get USDC funded by the Earn Pool, repay any time." />
        <Panel className="flex flex-col items-start gap-4 p-6 sm:p-8">
          <div className="grid size-10 place-items-center rounded-lg border bg-raised"><Layers className="size-4 text-muted-foreground" /></div>
          <div>
            <h2 className="text-lg font-medium">No free credit-eligible shares</h2>
            <p className="mt-1 max-w-[54ch] text-sm leading-relaxed text-muted-foreground">Buy SPYX, NVDAX, AAPLX, GLDX, or TSLAX in Markets — or repay an open loan to release pledged shares.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link href="/markets"><TrendingUp className="size-4" />Buy stocks</Link></Button>
            {first && <Button asChild variant="secondary"><Link href={`/loans/${first.id}`}>Go to your loan</Link></Button>}
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div>
      <PageHead title="Borrow" sub="Choose which stock and how many shares to pledge. Funded directly by the Kedge Earn Pool." />

      {eligibleHoldings.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Collateral asset">
          {eligibleHoldings.map(h => (
            <button key={h.symbol} role="radio" aria-checked={h.symbol === t.symbol}
              onClick={() => { setSymbol(h.symbol); setRaw(''); setRefusal(null); }}
              className={cn('flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm transition-colors',
                h.symbol === t.symbol ? 'border-primary/70 bg-primary/10 text-foreground' : 'bg-card text-muted-foreground hover:text-foreground')}>
              <span className="font-semibold">{h.symbol}</span>
              <span className="text-xs tnum">{usdFloor(micro(h.borrowPowerMicro))} · {h.maxLtvBps / 100}%</span>
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr] lg:gap-5">
        <Panel className="p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="amount" className="text-sm text-muted-foreground">Amount to borrow against {t.symbol}</label>
            <span className="rounded-full bg-subtle px-2.5 py-0.5 text-2xs font-medium text-muted-foreground">{t.tierLabel}</span>
          </div>
          <div className={cn('mt-2 flex items-baseline gap-1 border-b pb-3 transition-colors focus-within:border-primary/60', over && 'border-bad/60')}>
            <span className="text-3xl font-semibold text-muted-foreground">$</span>
            <input id="amount" inputMode="decimal" autoComplete="off" placeholder="0.00" value={raw}
              onChange={e => { setRefusal(null); setRaw(e.target.value.replace(/[^0-9.]/g, '')); }}
              className="w-full min-w-0 bg-transparent text-3xl font-semibold tracking-tight outline-none tnum placeholder:text-muted-foreground/40 sm:text-[2.75rem]" />
          </div>
          <p className={cn('mt-2 text-sm tnum', over ? 'text-bad' : 'text-muted-foreground')}>
            {over
              ? `Over your limit of ${usdFloor(maxAllowed)}`
              : `Up to ${usdFloor(t.max)} · ${t.limitBps / 100}% LTV while NYSE is ${t.closed ? 'closed' : 'open'}`}
          </p>
          <div className="mt-6">
            <Slider value={[Math.min(amt, maxAllowed)]} max={Math.max(maxAllowed, 0.01)} step={1} onValueChange={v => set(v[0])} aria-label="Amount" disabled={maxAllowed <= 0} />
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {QUICK.map(q => (
              <button key={q} onClick={() => set(Math.floor(maxAllowed * q * 100) / 100)} disabled={maxAllowed <= 0}
                className="h-9 rounded-md border bg-background text-sm font-medium text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground disabled:opacity-40">
                {q === 1 ? 'Max' : `${q * 100}%`}
              </button>
            ))}
          </div>

          <div className="mt-6 rounded-lg border bg-background/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium">Collateral pledge</span>
              <div className="flex gap-1 rounded-md bg-subtle p-0.5 text-xs">
                <button onClick={() => setPledgeMode('smart')} className={cn('rounded px-2.5 py-1 transition-colors', pledgeMode === 'smart' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground')}>Smart pledge</button>
                <button onClick={() => setPledgeMode('all')} className={cn('rounded px-2.5 py-1 transition-colors', pledgeMode === 'all' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground')}>All free shares</button>
              </div>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground tnum">
              {pledgeMode === 'smart'
                ? <>Pledges <span className="font-medium text-foreground">{pledgedShares.toFixed(4)} {t.symbol}</span> and keeps <span className="font-medium text-foreground">{leftoverShares.toFixed(4)} {t.symbol}</span> free to trade or back another loan.</>
                : <>Pledges all <span className="font-medium text-foreground">{t.free.toFixed(4)} {t.symbol}</span> for the lowest possible LTV and widest drop cushion.</>}
            </p>
          </div>

          <div className="mt-5 grid gap-3">
            {data.pricingPaused && <Notice>Pricing is paused, so new loans wait. This clears when the price sources agree again.</Notice>}
            {refusal && <Notice tone="bad">{refusal}</Notice>}
          </div>
          <Button size="lg" className="mt-5 h-12 w-full text-base active:scale-[0.98]" disabled={!ok} onClick={() => setConfirm(true)}>
            {amt > 0 ? `Review ${usd(amt)} loan` : 'Enter an amount'}
          </Button>
        </Panel>

        <Panel className="p-5 sm:p-6">
          <h2 className="text-base font-medium">Your terms · {t.symbol}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Risk-tiered rules enforced by the live credit engine.</p>
          <div className="mt-6"><HealthRail ltvBps={ltvBps} maxLtvBps={t.limitBps} liqBps={t.liq} size="lg" /></div>
          <dl className="mt-6 divide-y text-sm">
            <Row k="Loan to value" v={<NumberFlow value={ltvBps / 100} suffix="%" format={{ maximumFractionDigits: 1 }} className="tnum" />} />
            <Row k="Interest" v={`${t.apr / 100}% a year`} />
            <Row k="Cost per day" v={<NumberFlow value={daily} format={{ style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 4 }} className="tnum" />} />
            <Row k="Shares pledged" v={`${pledgedShares.toFixed(4)} ${t.symbol}`} />
            <Row k="Earn Pool liquidity" v={data.pool ? usdFloor(micro(data.pool.availableMicro)) : '—'} />
            <Row k="Sale line" v={amt > 0 ? <span className="tnum">{usd(saleLine)} <span className="text-muted-foreground">({drop > 0 ? '−' : ''}{Math.abs(drop).toFixed(1)}%)</span></span> : '—'}
              hint={`If ${t.symbol} falls to this price (${t.liq / 100}% LTV), Kedge sells just enough to restore safety.`} />
          </dl>
        </Panel>
      </div>

      <Dialog open={confirm} onOpenChange={o => !busy && setConfirm(o)}>
        <DialogContent className="sm:max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:translate-y-0 max-sm:max-w-full max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <DialogHeader>
            <DialogTitle>Borrow {usd(amt)}</DialogTitle>
            <DialogDescription>USDC lands from the Earn Pool right away. Only your pledged {t.symbol} shares are locked.</DialogDescription>
          </DialogHeader>
          <dl className="divide-y rounded-lg border text-sm">
            <Row k="You receive" v={usd(amt)} pad />
            <Row k="Pledged" v={`${pledgedShares.toFixed(4)} ${t.symbol}`} pad />
            <Row k="Remaining free" v={`${leftoverShares.toFixed(4)} ${t.symbol}`} pad />
            <Row k="Interest" v={`${t.apr / 100}% a year, by the second`} pad />
            <Row k="Sale line" v={`${usd(saleLine)} per ${t.symbol}`} pad />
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
