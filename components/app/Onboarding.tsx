'use client';
import { useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { ArrowRight, Clock3, Lock, LineChart, PiggyBank } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { cn } from '@/lib/utils';
import { nano, usdFloor } from '@/lib/app/fmt';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { usePaper } from './store';

const CHOICES = [1_000, 5_000, 25_000] as const;
const MODES = [
  { id: 'balanced', title: 'Balanced portfolio', desc: 'SPYX + NVDAX + GLDX + cash' },
  { id: 'cash', title: 'USDC cash', desc: 'Pick & buy any stock yourself' },
  { id: 'spyx', title: 'S&P 500 only', desc: '100% SPYX + interest cash' },
] as const;

const POINTS = [
  { icon: Lock, t: 'Anchored Buy Protection (R13)', d: 'Buy SPYX, NVDAX, AAPLX, GLDX, TSLAX & 2,000+ stocks with live 24/7 perpetual price guards.' },
  { icon: Clock3, t: 'Smart-Pledge Credit, 24/7', d: 'Lock only the shares needed for a loan, keep the rest free, and cash out via Gateway ramps.' },
  { icon: LineChart, t: 'Dual-Venue Perp Pricing', d: 'When NYSE is closed, every loan and buy quote checks live True Markets & Hyperliquid perps.' },
  { icon: PiggyBank, t: 'Two-Sided Earn Pool', d: 'USDC savers earn 85% of borrower interest, backed by overcollateralized stock positions.' },
];

export function Onboarding() {
  const { anchor, create } = usePaper();
  const [usd, setUsd] = useState<number>(5_000);
  const [mode, setMode] = useState<'balanced' | 'cash' | 'spyx'>('balanced');
  const [busy, setBusy] = useState(false);
  const closed = anchor?.marketState !== 'open';
  const limitBps = closed ? 3500 : 5000;
  const price = anchor?.ok && anchor.priceNano ? nano(anchor.priceNano) : null;

  const go = async () => {
    setBusy(true);
    const r = await create(usd, mode);
    if (!r.ok) { toast.error(r.message); setBusy(false); }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div className="hairline-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_70%)]" aria-hidden />
      <header className="relative mx-auto flex max-w-[1120px] items-center justify-between px-5 pt-5 lg:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          <Link href="/login" className="inline-flex h-9 items-center rounded-md px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-subtle hover:text-foreground">
            Sign in
          </Link>
          <Link href="/live" className="inline-flex h-9 items-center gap-1.5 rounded-md border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-subtle">
            <span className="size-1.5 rounded-full bg-good" aria-hidden />Live Wallet
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <div className="relative mx-auto grid min-h-[calc(100dvh-64px)] max-w-[1120px] items-center gap-8 px-5 py-8 lg:grid-cols-[1.1fr_1fr] lg:gap-12 lg:px-8">
        <div>
          <h1 className="max-w-[16ch] text-3xl font-semibold leading-[1.08] tracking-tight sm:text-[3.1rem]">
            Own US stocks. Never be forced to sell.
          </h1>
          <p className="mt-4 max-w-[48ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
            Buy tokenized US stocks and gold on True Markets with live price protection, unlock an instant USDC credit line, or earn yield funding loans.
          </p>
          <ul className="mt-6 grid max-w-[54ch] gap-3.5 sm:mt-8 sm:gap-4">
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
          <p className="text-sm font-medium">Start in Paper Sandbox</p>
          <p className="mt-1 text-sm text-muted-foreground">Live True Markets quotes &amp; perps, zero real money required.</p>

          <div role="radiogroup" aria-label="Starting balance" className="mt-5 grid grid-cols-3 gap-2">
            {CHOICES.map(c => (
              <button key={c} role="radio" aria-checked={usd === c} onClick={() => setUsd(c)}
                className={cn('h-12 rounded-lg border bg-background text-base font-medium tnum transition-colors hover:border-foreground/20',
                  usd === c && 'border-primary/70 bg-primary/[0.06] text-foreground')}>${c.toLocaleString('en-US')}</button>
            ))}
          </div>

          <div role="radiogroup" aria-label="Starting portfolio" className="mt-4 grid gap-2">
            {MODES.map(m => (
              <button key={m.id} role="radio" aria-checked={mode === m.id} onClick={() => setMode(m.id)}
                className={cn('flex items-center justify-between rounded-lg border bg-background px-3.5 py-2.5 text-left transition-colors hover:border-foreground/20',
                  mode === m.id && 'border-primary/70 bg-primary/[0.06]')}>
                <span className="text-sm font-medium">{m.title}</span>
                <span className="text-xs text-muted-foreground">{m.desc}</span>
              </button>
            ))}
          </div>

          <dl className="mt-5 divide-y rounded-lg border bg-background/60 text-sm">
            <div className="flex justify-between px-4 py-2.5"><dt className="text-muted-foreground">SPYX anchor now</dt><dd className="tnum">{price ? usdFloor(price) : '—'}</dd></div>
            <div className="flex justify-between px-4 py-2.5"><dt className="text-muted-foreground">NYSE status</dt><dd className="capitalize">{closed ? 'Closed (24/7 perps active)' : 'Open'}</dd></div>
            <div className="flex justify-between px-4 py-2.5"><dt className="text-muted-foreground">SPYX limit now</dt><dd className="font-medium text-primary tnum">{limitBps / 100}% LTV</dd></div>
          </dl>

          <Button size="lg" className="mt-5 h-12 w-full text-base active:scale-[0.98]" onClick={go} disabled={busy || (mode !== 'cash' && !anchor?.ok)}>
            {busy ? 'Opening…' : 'Open paper account'} {!busy && <ArrowRight className="size-4" />}
          </Button>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            No email needed. Want to buy real stocks on Solana?{' '}
            <Link href="/live" className="font-medium text-primary hover:underline">Create a Live Wallet →</Link>
          </p>
        </motion.div>
      </div>
    </div>
  );
}
