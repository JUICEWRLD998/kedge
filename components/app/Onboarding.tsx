'use client';
import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Clock3, Lock, LineChart } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { cn } from '@/lib/utils';
import { nano, usdFloor } from '@/lib/app/fmt';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { usePaper } from './store';

const CHOICES = [1_000, 5_000, 25_000] as const;
const POINTS = [
  { icon: Lock, t: 'Your shares stay yours', d: 'Pledged, not sold. Repay and every share comes back.' },
  { icon: Clock3, t: 'Cash in seconds, any hour', d: 'Weekends included. Interest runs by the second at 9% a year.' },
  { icon: LineChart, t: 'Priced like the market, not the pool', d: 'When NYSE is closed, Kedge prices from the S&P 500 futures, not a stale token pool.' },
];

/** First visit: pick a paper balance, see the real borrowing limit at the live price, open the account. One screen, no sign-up. */
export function Onboarding() {
  const { anchor, create } = usePaper();
  const [usd, setUsd] = useState<number>(5_000);
  const [busy, setBusy] = useState(false);
  const closed = anchor?.marketState !== 'open';
  const limitBps = closed ? 3500 : 5000;
  const price = anchor?.ok && anchor.priceNano ? nano(anchor.priceNano) : null;

  const go = async () => {
    setBusy(true);
    const r = await create(usd);
    if (!r.ok) { toast.error(r.message); setBusy(false); }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div className="hairline-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_70%)]" aria-hidden />
      <div className="absolute right-4 top-4 z-10"><ThemeToggle /></div>
      <div className="relative mx-auto grid min-h-dvh max-w-[1120px] items-center gap-12 px-5 py-10 lg:grid-cols-[1.1fr_1fr] lg:px-8">
        <div>
          <Logo />
          <h1 className="mt-12 max-w-[16ch] text-3xl font-semibold leading-[1.08] tracking-tight sm:text-[3.25rem]">
            Cash against your S&amp;P&nbsp;500 shares. Keep the shares.
          </h1>
          <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-muted-foreground">
            Kedge lends dollars against tokenized S&amp;P 500 shares, priced live from True Markets. Try it with a paper account: real prices, paper money.
          </p>
          <ul className="mt-10 grid max-w-[52ch] gap-5">
            {POINTS.map(p => (
              <li key={p.t} className="flex gap-3.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-card"><p.icon className="size-4 text-primary" strokeWidth={1.75} /></span>
                <span><span className="block text-base font-medium">{p.t}</span><span className="mt-0.5 block text-sm leading-relaxed text-muted-foreground">{p.d}</span></span>
              </li>
            ))}
          </ul>
        </div>

        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
          className="rounded-2xl border bg-card p-5 shadow-[var(--shadow-card)] sm:p-7">
          <p className="text-sm font-medium">Open a paper account</p>
          <p className="mt-1 text-sm text-muted-foreground">Start with paper SPYX at today&apos;s live price.</p>
          <div role="radiogroup" aria-label="Starting balance" className="mt-5 grid grid-cols-3 gap-2">
            {CHOICES.map(c => (
              <button key={c} role="radio" aria-checked={usd === c} onClick={() => setUsd(c)}
                className={cn('h-14 rounded-lg border bg-background text-base font-medium tnum transition-colors hover:border-foreground/20',
                  usd === c && 'border-primary/70 bg-primary/[0.06] text-foreground')}>${c.toLocaleString('en-US')}</button>
            ))}
          </div>
          <dl className="mt-6 divide-y rounded-lg border bg-background/60 text-sm">
            <div className="flex justify-between px-4 py-3"><dt className="text-muted-foreground">SPYX price now</dt><dd className="tnum">{price ? usdFloor(price) : '—'}</dd></div>
            <div className="flex justify-between px-4 py-3"><dt className="text-muted-foreground">Shares you start with</dt><dd className="tnum">{price ? (usd / price).toFixed(4) : '—'} SPYX</dd></div>
            <div className="flex justify-between px-4 py-3"><dt className="text-muted-foreground">You could borrow now</dt><dd className="font-medium text-primary tnum">{usdFloor((usd * limitBps) / 10_000)}</dd></div>
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">NYSE is {closed ? 'closed, so the limit is 35%' : 'open, so the limit is 50%'} of your shares&apos; value.</p>
          <Button size="lg" className="mt-6 h-12 w-full text-base active:scale-[0.98]" onClick={go} disabled={busy || !anchor?.ok}>
            {busy ? 'Opening…' : 'Open paper account'} {!busy && <ArrowRight className="size-4" />}
          </Button>
          <p className="mt-3 text-center text-xs text-muted-foreground">No email, no wallet. Nothing real is lent or moved.</p>
        </motion.div>
      </div>
    </div>
  );
}
