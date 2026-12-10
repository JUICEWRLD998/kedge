'use client';
import { useEffect, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { ShieldCheck, PiggyBank, ArrowDownLeft, ArrowUpRight, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { Progress } from '@/components/ds/progress';
import { Skeleton } from '@/components/ds/skeleton';
import type { EarnPoolJson } from '@/lib/app/types';
import { micro, usd, usdFloor } from '@/lib/app/fmt';
import { usePaper } from './store';
import { Panel, PageHead, Notice } from './ui';

export function Earn() {
  const { data, status, create, earn } = usePaper();
  const [publicPool, setPublicPool] = useState<EarnPoolJson | null>(null);
  const [poolErr, setPoolErr] = useState(false);
  const [tab, setTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [raw, setRaw] = useState('250');
  const [busy, setBusy] = useState(false);
  const [openingAcc, setOpeningAcc] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Always load live pool metrics directly from /api/paper/earn so Earn renders immediately even before an account exists!
  useEffect(() => {
    if (data?.pool) return;
    fetch('/api/paper/earn', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('failed'))))
      .then(j => { if (j?.pool) setPublicPool(j.pool); else setPoolErr(true); })
      .catch(() => setPoolErr(true));
  }, [data?.pool]);

  const p = data?.pool ?? publicPool;

  if (!p) {
    if (poolErr) {
      return (
        <div className="max-w-2xl">
          <PageHead title="Earn" sub="Supply USDC to fund overcollateralized stock loans." />
          <Notice tone="bad">Could not load live Earn Pool data. Refresh to try again.</Notice>
        </div>
      );
    }
    return (
      <div aria-busy className="grid gap-4">
        <Skeleton className="h-12 w-56" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28 rounded-xl" /><Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" /><Skeleton className="h-28 rounded-xl" />
        </div>
      </div>
    );
  }

  const tvl = micro(p.totalLiquidityMicro);
  const borrowed = micro(p.totalBorrowedMicro);
  const avail = micro(p.availableMicro);
  const utilPct = p.utilizationBps / 100;
  const liveApy = p.liveSaverApyBps / 100;
  const targetApy = p.targetSaverApyBps / 100;
  const backingPct = p.backingRatioBps / 100;
  const myDep = micro(data?.account.earnDepositedMicro ?? '0');
  const cash = micro(data?.account.cashMicro ?? '0');
  const maxAct = tab === 'deposit' ? cash : Math.min(myDep, avail);
  const amt = Math.max(0, Number(raw) || 0);

  const submit = async () => {
    setBusy(true); setErr(null);
    const r = await earn(tab, amt.toFixed(2));
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    toast.success(tab === 'deposit' ? `Deposited ${usd(amt)} to Earn Pool` : `Withdrew ${usd(amt)} from Earn Pool`);
    setRaw('');
  };

  const openSandbox = async () => {
    setOpeningAcc(true);
    const r = await create(5000, 'balanced');
    setOpeningAcc(false);
    if (!r.ok) toast.error(r.message);
    else toast.success('Paper portfolio opened ($5,000, incl. $500 USDC)');
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHead
          title="Earn"
          sub="Supply USDC to fund overcollateralized stock loans. 85% of every borrower's interest flows pro-rata to savers."
        />
        <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-warn/40 bg-warn/10 px-3 text-xs font-medium text-warn">
          <span className="size-1.5 rounded-full bg-warn" />Paper Sandbox · Live Pool Math
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Panel className="p-4 sm:p-5">
          <p className="text-xs text-muted-foreground">Live Saver APY</p>
          <p className="mt-1 text-2xl font-semibold text-primary tnum">{liveApy.toFixed(2)}%</p>
          <p className="mt-1 text-xs text-muted-foreground tnum">Projected at 65% util: {targetApy.toFixed(2)}%</p>
        </Panel>
        <Panel className="p-4 sm:p-5">
          <p className="text-xs text-muted-foreground">Pool Liquidity (TVL)</p>
          <NumberFlow className="mt-1 block text-2xl font-semibold tnum" value={tvl} format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }} />
          <p className="mt-1 text-xs text-muted-foreground tnum">{usdFloor(avail)} available to lend</p>
        </Panel>
        <Panel className="p-4 sm:p-5">
          <p className="text-xs text-muted-foreground">Active Loans Funded</p>
          <NumberFlow className="mt-1 block text-2xl font-semibold tnum" value={borrowed} format={{ style: 'currency', currency: 'USD' }} />
          <p className="mt-1 text-xs text-muted-foreground tnum">Utilization {utilPct.toFixed(2)}% · Avg APR {(p.weightedBorrowAprBps / 100).toFixed(2)}%</p>
        </Panel>
        <Panel className="p-4 sm:p-5">
          <p className="text-xs text-muted-foreground">Stock Collateral Backing</p>
          <p className="mt-1 text-2xl font-semibold text-good tnum">{backingPct > 0 ? `${backingPct.toFixed(0)}%` : '100% Cash'}</p>
          <p className="mt-1 text-xs text-muted-foreground">Protected by 24/7 perp sale lines</p>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr] lg:gap-5">
        <Panel className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-medium">Your Earn position</h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-2.5 py-0.5 text-xs font-medium text-primary">
              <PiggyBank className="size-3.5" />{usd(myDep)} deposited
            </span>
          </div>

          {status === 'none' ? (
            <div className="mt-5 rounded-xl border border-dashed bg-background/50 p-5">
              <p className="text-sm font-medium">Open a paper account to deposit USDC</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Start with $5,000 in Paper Sandbox (including $500 USDC cash) to test depositing into the Earn Pool and watching utilization update live.
              </p>
              <Button onClick={openSandbox} disabled={openingAcc} className="mt-4 h-10 active:scale-[0.98]">
                {openingAcc ? 'Opening…' : 'Open paper account'}{!openingAcc && <ArrowRight className="size-4" />}
              </Button>
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-lg bg-subtle p-1">
                <button onClick={() => { setTab('deposit'); setErr(null); }}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors ${tab === 'deposit' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'}`}>
                  <ArrowDownLeft className="size-4" />Deposit USDC
                </button>
                <button onClick={() => { setTab('withdraw'); setErr(null); }}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors ${tab === 'withdraw' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'}`}>
                  <ArrowUpRight className="size-4" />Withdraw
                </button>
              </div>

              <div className="mt-5">
                <label htmlFor="earn-amt" className="text-xs text-muted-foreground">{tab === 'deposit' ? 'Amount to deposit' : 'Amount to withdraw'}</label>
                <div className="mt-1.5 flex items-baseline gap-1.5 border-b pb-2.5 focus-within:border-primary/60">
                  <span className="text-2xl font-semibold text-muted-foreground">$</span>
                  <input id="earn-amt" inputMode="decimal" value={raw} onChange={e => { setErr(null); setRaw(e.target.value.replace(/[^0-9.]/g, '')); }}
                    placeholder="0.00" className="w-full min-w-0 bg-transparent text-3xl font-semibold outline-none tnum" />
                  <button onClick={() => setRaw(Math.floor(maxAct * 100) / 100 > 0 ? (Math.floor(maxAct * 100) / 100).toFixed(2) : '')}
                    className="shrink-0 rounded-md border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground">Max</button>
                </div>
                <p className="mt-2 text-xs text-muted-foreground tnum">
                  {tab === 'deposit' ? `Available in wallet: ${usdFloor(cash)}` : `Withdrawable now: ${usdFloor(maxAct)} (protected by pool liquidity)`}
                </p>
              </div>

              {err && <div className="mt-4"><Notice tone="bad">{err}</Notice></div>}

              <Button size="lg" className="mt-6 h-11 w-full active:scale-[0.98]" disabled={busy || amt < 1 || amt > maxAct} onClick={submit}>
                {busy ? 'Processing…' : tab === 'deposit' ? `Deposit ${amt > 0 ? usd(amt) : ''}` : `Withdraw ${amt > 0 ? usd(amt) : ''}`}
              </Button>
            </>
          )}
        </Panel>

        <Panel className="p-5 sm:p-6">
          <h2 className="text-base font-medium">How the two-sided pool works</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Every loan opened on Borrow draws directly from this pool. If available liquidity hits $0, new loans pause with Rule R12 until savers deposit or borrowers repay.
          </p>
          <div className="mt-5">
            <div className="flex justify-between text-xs text-muted-foreground"><span>Pool utilization</span><span className="tnum">{utilPct.toFixed(2)}%</span></div>
            <Progress value={Math.min(100, utilPct)} className="mt-2 h-2" />
          </div>
          <dl className="mt-5 divide-y text-sm">
            <div className="flex justify-between gap-4 py-2.5"><dt className="text-muted-foreground">Interest split</dt><dd className="text-right font-medium">85% savers / 15% reserve</dd></div>
            <div className="flex justify-between gap-4 py-2.5"><dt className="text-muted-foreground">Protocol seed</dt><dd className="text-right font-medium tnum">{usdFloor(micro(p.seedMicro))}</dd></div>
            <div className="flex justify-between gap-4 py-2.5"><dt className="text-muted-foreground">Community saver deposits</dt><dd className="text-right font-medium tnum">{usdFloor(micro(p.saverDepositsMicro))}</dd></div>
            <div className="flex justify-between gap-4 py-2.5"><dt className="text-muted-foreground">Collateral custody</dt><dd className="text-right font-medium">Isolated per-loan wallets</dd></div>
          </dl>
          <div className="mt-4 flex items-start gap-2 rounded-lg border bg-raised/60 p-3 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-good" />
            <span>Paper Sandbox runs the exact pool accounting and liquidity refusal (R12). Public real-money USDC deposits require regulated partner-lender onboarding.</span>
          </div>
        </Panel>
      </div>
    </div>
  );
}
