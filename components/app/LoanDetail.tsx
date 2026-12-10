'use client';
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import Link from 'next/link';
import NumberFlow from '@number-flow/react';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { Skeleton } from '@/components/ds/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ds/dialog';
import { cn } from '@/lib/utils';
import { dateTime, liveDebtMicro, micro, nano, shares, usd, usdFloor } from '@/lib/app/fmt';
import { usePaper, useNow } from './store';
import { Panel, PanelHead, Notice } from './ui';
import { HealthBadge, HealthRail } from './HealthRail';
import { EventRow } from './EventRow';
import { StressPanel } from './WhatIf';
import { coachLine } from '@/lib/app/coach';

export function LoanDetail({ id }: { id: string }) {
  const { data, status, readAt, repay, addCollateral, ramp } = usePaper();
  const now = useNow();
  const [dlg, setDlg] = useState<'repay' | 'collateral' | null>(null);
  const [rampBusy, setRampBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  useEffect(() => { const t = setTimeout(() => setArmed(true), 150); return () => clearTimeout(t); }, []);
  if (status === 'loading' || !data) return (
    <div aria-busy><Skeleton className="mb-5 h-4 w-16" /><div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]"><Skeleton className="h-[370px] rounded-xl" /><Skeleton className="h-[370px] rounded-xl" /></div><Skeleton className="mt-5 h-[150px] rounded-xl" /></div>
  );
  const loan = data.loans.find(l => l.id === id);
  if (!loan) return (
    <div className="py-24 text-center">
      <p className="text-lg font-medium">This loan isn&apos;t in your account</p>
      <p className="mt-1 text-sm text-muted-foreground">It may belong to a different browser.</p>
      <Button asChild variant="secondary" className="mt-6"><Link href="/">Back home</Link></Button>
    </div>
  );
  const sym = loan.symbol ?? 'SPYX';
  const holding = data.holdings?.find(h => h.symbol === sym);
  const freeAssetShares = holding ? shares(holding.freeUnits) : (sym === 'SPYX' ? shares(data.account.sharesUnits) : 0);
  const assetAnchorNano = data.anchors?.[sym]?.priceNano ?? data.anchor.priceNano ?? null;
  const open = loan.status === 'open';
  const live = liveDebtMicro(loan.principalMicro, loan.interestMicro, loan.aprBps, readAt, now, open);
  const price = assetAnchorNano ? nano(assetAnchorNano) : null;
  const sale = loan.saleLineNano ? nano(loan.saleLineNano) : null;
  const drop = price && sale ? (1 - sale / price) * 100 : null;
  const events = data.events.filter(e => e.loanId === id);
  const daily = (micro(loan.principalMicro) * loan.aprBps) / 10_000 / 365;
  const fresh = open && now - Date.parse(loan.openedAt) < 20_000;
  const sum = (k: string, f: (e: (typeof events)[number]) => number) => events.filter(e => e.kind === k).reduce((t, e) => t + f(e), 0);
  const borrowed = sum('borrow', e => micro(e.amountMicro));
  const repaid = sum('repay', e => micro(e.amountMicro));
  const interestPaid = sum('repay', e => micro(e.detail?.interestMicro));
  const saleProceeds = sum('sale', e => micro(e.amountMicro));
  const released = sum('release', e => shares(e.sharesUnits ?? '0'));
  const days = loan.closedAt ? (Date.parse(loan.closedAt) - Date.parse(loan.openedAt)) / 86_400_000 : 0;
  const enter = (i: number) => (fresh ? { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.35, ease: [0.23, 1, 0.32, 1] as const, delay: i * 0.06 } } : {});

  const cashOutRamp = async () => {
    setRampBusy(true);
    const amt = Math.max(5, Math.min(5000, micro(loan.principalMicro))).toFixed(2);
    const r = await ramp({ direction: 'offramp', provider: 'paypal', amount: amt });
    setRampBusy(false);
    if (!r.ok) { toast.error(r.message); return; }
    if (r.redirectUrl) {
      toast.success('Live Gateway Off-Ramp link ready', {
        description: String(r.note ?? ''),
        action: { label: 'Open checkout', onClick: () => window.open(String(r.redirectUrl), '_blank', 'noopener') },
      });
    } else {
      toast.info('Gateway Off-Ramp preview', { description: String(r.note ?? '') });
    }
  };

  return (
    <div>
      <Link href="/" className="mb-5 inline-flex lg:hidden items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" />Home</Link>
      <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr] lg:gap-5">
        <motion.div {...enter(0)}><Panel className="h-full p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-subtle px-2 py-0.5 text-xs font-semibold">{sym}</span>
              <p className="text-sm text-muted-foreground">Opened {dateTime(loan.openedAt)}</p>
            </div>
            {open ? <HealthBadge health={loan.health} /> : <span className="inline-flex h-6 items-center rounded-full bg-subtle px-2.5 text-xs font-medium">{loan.status === 'closed' ? 'Repaid' : 'Closed by sale'}</span>}
          </div>
          {open ? (<>
          <p className="mt-6 text-sm text-muted-foreground">You owe</p>
          <NumberFlow className="mt-1 block text-3xl font-semibold tracking-tight tnum sm:text-[2.75rem]" value={fresh && !armed ? 0 : live.debt / 1e6}
            format={{ style: 'currency', currency: 'USD', minimumFractionDigits: 6, maximumFractionDigits: 6 }} />
          <p className="mt-1.5 text-sm text-muted-foreground tnum">{usd(micro(loan.principalMicro))} borrowed · {usd(live.interest / 1e6, 6)} interest so far · {usd(daily, 4)} a day</p>
          <p className="mt-3 max-w-[60ch] text-base leading-relaxed">{coachLine(loan, assetAnchorNano)}</p>
          </>) : (<>
          <p className="mt-6 text-sm text-muted-foreground">{loan.status === 'closed' ? 'Repaid in full' : 'Settled by a sale'}</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight tnum sm:text-[2.75rem]">{usd(loan.status === 'closed' ? repaid : saleProceeds, 6)}</p>
          <p className="mt-1.5 text-sm text-muted-foreground tnum">{usd(borrowed)} borrowed · {usd(interestPaid, 6)} interest paid · open {days < 1 ? `${Math.max(1, Math.round(days * 1440))} min` : `${days.toFixed(1)} days`}</p>
          </>)}

          {open && (
            <>
              <div className="mt-8"><HealthRail ltvBps={loan.ltvBps} maxLtvBps={loan.maxLtvBps} liqBps={loan.liqThresholdBps} size="lg" enter={fresh} /></div>
              <div className="mt-8 flex flex-wrap gap-2.5">
                <Button size="lg" className="h-11 flex-1 active:scale-[0.98]" onClick={() => setDlg('repay')}>Repay</Button>
                <Button size="lg" variant="secondary" className="h-11 flex-1 active:scale-[0.98]" onClick={() => setDlg('collateral')} disabled={freeAssetShares <= 0}>Add {sym}</Button>
                <Button size="lg" variant="outline" className="h-11 active:scale-[0.98]" onClick={cashOutRamp} disabled={rampBusy}>
                  {rampBusy ? 'Opening…' : 'Cash out'}<ArrowUpRight className="size-4" />
                </Button>
              </div>
            </>
          )}
        </Panel></motion.div>

        <motion.div {...enter(1)}><Panel className="h-full p-5 sm:p-6">
          <h2 className="text-base font-medium">{open ? 'Position' : 'Summary'}</h2>
          {!open ? (
          <dl className="mt-4 divide-y text-sm">
            <R k="Collateral" v={sym} />
            <R k="Borrowed" v={usd(borrowed)} />
            <R k="Interest paid" v={usd(interestPaid, 6)} />
            {saleProceeds > 0 && <R k="Sale proceeds" v={usd(saleProceeds)} />}
            <R k="Shares returned" v={`${released.toFixed(4)} ${sym}`} />
            <R k="Opened" v={dateTime(loan.openedAt)} />
            {loan.closedAt && <R k="Closed" v={dateTime(loan.closedAt)} />}
          </dl>
          ) : (
          <dl className="mt-4 divide-y text-sm">
            <R k="Shares held" v={`${shares(loan.sharesUnits).toFixed(4)} ${sym}`} />
            <R k="Their value now" v={usdFloor(micro(loan.valueMicro))} />
            <R k="Loan to value" v={`${(loan.ltvBps / 100).toFixed(1)}%`} />
            <R k="Sale line" v={sale ? <>{usd(sale)}{drop !== null && <span className="text-muted-foreground"> ({drop > 0 ? '−' : '+'}{Math.abs(drop).toFixed(1)}%)</span>}</> : '—'} />
            <R k="After a sale" v={`Back to ${loan.targetLtvBps / 100}%`} />
            <R k="Interest" v={`${loan.aprBps / 100}% a year`} />
          </dl>
          )}
          {open && loan.health === 'watch' && <div className="mt-4"><Notice>This loan is over today&apos;s borrowing limit. Nothing happens unless it reaches the sale line; repaying or adding shares brings it back.</Notice></div>}
        </Panel></motion.div>
      </div>

      {open && <div className="mt-4 lg:mt-5"><StressPanel loanId={loan.id} /></div>}

      <motion.div {...enter(2)}><Panel className="mt-4 lg:mt-5">
        <PanelHead title="Receipts" sub="Every step of this loan, newest first." />
        <ul className="divide-y px-5 pb-1">{events.length ? events.map(e => <EventRow key={e.id} e={e} />) : <li className="py-8 text-center text-sm text-muted-foreground">No receipts yet.</li>}</ul>
      </Panel></motion.div>

      <RepayDialog open={dlg === 'repay'} onClose={() => setDlg(null)} owe={live.debt / 1e6} cash={micro(data.account.cashMicro)}
        submit={async b => { const r = await repay(id, b); if (r.ok) toast.success(r.closed ? `Loan repaid. Your ${sym} shares are back.` : 'Payment made'); return r; }} />
      <CollateralDialog open={dlg === 'collateral'} onClose={() => setDlg(null)} symbol={sym} free={freeAssetShares}
        submit={async s => { const r = await addCollateral(id, s); if (r.ok) toast.success('Collateral added'); return r; }} />
    </div>
  );
}

function R({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-4 py-3"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium tnum">{v}</dd></div>;
}

type Res = { ok: boolean; message?: string };
function RepayDialog({ open, onClose, owe, cash, submit }: { open: boolean; onClose: () => void; owe: number; cash: number; submit: (b: { amount?: string; all?: boolean }) => Promise<Res> }) {
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (b: { amount?: string; all?: boolean }) => {
    setBusy(true); setErr(null);
    const r = await submit(b);
    setBusy(false);
    if (r.ok) { setRaw(''); onClose(); } else setErr(r.message ?? 'Refused.');
  };
  const amt = Number(raw) || 0;
  return (
    <Dialog open={open} onOpenChange={o => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:translate-y-0 max-sm:max-w-full max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <DialogHeader><DialogTitle>Repay</DialogTitle><DialogDescription>Interest is paid first, then principal. Repay in full and every share is released.</DialogDescription></DialogHeader>
        <div className="flex items-baseline gap-1 border-b pb-2 focus-within:border-primary/60">
          <span className="text-2xl font-semibold text-muted-foreground">$</span>
          <input autoFocus inputMode="decimal" placeholder="0.00" value={raw} onChange={e => setRaw(e.target.value.replace(/[^0-9.]/g, ''))}
            className="w-full bg-transparent text-2xl font-semibold outline-none tnum placeholder:text-muted-foreground/40" aria-label="Amount to repay" />
        </div>
        <p className="text-sm text-muted-foreground tnum">You owe {usd(owe, 6)} · cash {usdFloor(cash)}</p>
        {err && <Notice tone="bad">{err}</Notice>}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="secondary" onClick={() => run({ all: true })} disabled={busy || cash < owe}>Repay all</Button>
          <Button onClick={() => run({ amount: amt.toFixed(6) })} disabled={busy || amt <= 0} className={cn('active:scale-[0.98]')}>{busy ? 'Paying…' : amt > 0 ? `Pay ${usd(amt)}` : 'Pay'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CollateralDialog({ open, onClose, symbol, free, submit }: { open: boolean; onClose: () => void; symbol: string; free: number; submit: (s: string) => Promise<Res> }) {
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const amt = Number(raw) || 0;
  const run = async () => {
    setBusy(true); setErr(null);
    const r = await submit(amt.toFixed(8));
    setBusy(false);
    if (r.ok) { setRaw(''); onClose(); } else setErr(r.message ?? 'Refused.');
  };
  return (
    <Dialog open={open} onOpenChange={o => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:translate-y-0 max-sm:max-w-full max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <DialogHeader><DialogTitle>Add {symbol} collateral</DialogTitle><DialogDescription>Pledge more free {symbol} shares to lower this loan&apos;s LTV and move the sale line down.</DialogDescription></DialogHeader>
        <div className="flex items-baseline gap-2 border-b pb-2 focus-within:border-primary/60">
          <input autoFocus inputMode="decimal" placeholder="0.0000" value={raw} onChange={e => setRaw(e.target.value.replace(/[^0-9.]/g, ''))}
            className="w-full bg-transparent text-2xl font-semibold outline-none tnum placeholder:text-muted-foreground/40" aria-label="Shares to add" />
          <span className="text-sm text-muted-foreground">{symbol}</span>
          <button onClick={() => setRaw(free.toFixed(8))} className="rounded-md border px-2 py-1 text-xs text-muted-foreground hover:text-foreground">Max</button>
        </div>
        <p className="text-sm text-muted-foreground tnum">{free.toFixed(4)} {symbol} free</p>
        {err && <Notice tone="bad">{err}</Notice>}
        <DialogFooter><Button onClick={run} disabled={busy || amt <= 0} className="active:scale-[0.98]">{busy ? 'Adding…' : 'Add to loan'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
