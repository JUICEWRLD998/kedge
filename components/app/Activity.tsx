'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ExternalLink, KeyRound, TrendingUp, Layers } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { Skeleton } from '@/components/ds/skeleton';
import { cn } from '@/lib/utils';
import { dateTime, dayLabel } from '@/lib/app/fmt';
import type { PaperEvent } from '@/lib/app/types';
import { usePaper } from './store';
import { Panel, PageHead } from './ui';
import { EventRow } from './EventRow';

type LiveItem = {
  id: string;
  kind: 'wallet_created' | 'live_buy' | 'live_sell' | 'live_loan';
  title: string;
  sub: string;
  status: string;
  txHash: string | null;
  explorerUrl: string | null;
  createdAt: string;
};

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
  const [source, setSource] = useState<'live' | 'paper'>('paper');
  const [liveItems, setLiveItems] = useState<LiveItem[]>([]);
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveLoaded, setLiveLoaded] = useState(false);
  const [f, setF] = useState('all');
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    fetch('/api/live/activity', { cache: 'no-store' })
      .then(async r => {
        if (!r.ok) { setLiveConnected(false); setLiveItems([]); return; }
        const j = await r.json();
        setLiveConnected(Boolean(j.connected));
        setLiveItems(j.items ?? []);
        if (j.connected && status === 'none') setSource('live');
      })
      .catch(() => {})
      .finally(() => setLiveLoaded(true));
  }, [status]);

  // Auto-select Live tab if a real user only has a Live Wallet and no paper account
  useEffect(() => {
    if (liveConnected && status === 'none') setSource('live');
  }, [liveConnected, status]);

  const kinds = FILTERS.find(x => x.id === f)!.kinds;
  const rows = (data?.events ?? []).filter(e => !kinds || kinds.includes(e.kind));
  const groups: { day: string; items: PaperEvent[] }[] = [];
  for (const e of rows) {
    const d = dayLabel(e.createdAt);
    if (groups.at(-1)?.day !== d) groups.push({ day: d, items: [] });
    groups.at(-1)!.items.push(e);
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHead title="Activity" sub="On-chain history for your Live Wallet and full event receipts for your Paper Sandbox." />
        <div className="flex rounded-lg border bg-card p-1">
          <button
            onClick={() => setSource('live')}
            className={cn('flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
              source === 'live' ? 'bg-subtle text-foreground' : 'text-muted-foreground hover:text-foreground')}
          >
            <span className={cn('size-1.5 rounded-full', liveConnected ? 'bg-good' : 'bg-muted-foreground/50')} />
            Live Mainnet
          </button>
          <button
            onClick={() => setSource('paper')}
            className={cn('flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
              source === 'paper' ? 'bg-subtle text-foreground' : 'text-muted-foreground hover:text-foreground')}
          >
            Paper Sandbox
          </button>
        </div>
      </div>

      {source === 'live' ? (
        !liveLoaded ? (
          <Skeleton className="h-[280px] rounded-xl" />
        ) : !liveConnected ? (
          <Panel className="p-6 sm:p-8">
            <div className="flex flex-col items-start gap-4 sm:flex-row">
              <div className="grid size-10 shrink-0 place-items-center rounded-lg border bg-raised"><KeyRound className="size-4 text-primary" /></div>
              <div>
                <h2 className="text-base font-semibold">No Live Wallet connected in this browser</h2>
                <p className="mt-1 max-w-[52ch] text-sm leading-relaxed text-muted-foreground">
                  Create or sign into your non-custodial Solana wallet to see real True Markets stock orders, on-chain transactions, and Solscan receipts here.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button asChild size="sm"><Link href="/live">Open Live Wallet<ArrowRight className="size-3.5" /></Link></Button>
                  <Button asChild size="sm" variant="secondary"><Link href="/login">Sign in</Link></Button>
                </div>
              </div>
            </div>
          </Panel>
        ) : (
          <Panel>
            {liveItems.length ? (
              <ul className="divide-y px-5">
                {liveItems.map(item => (
                  <li key={item.id} className="flex items-start gap-3 py-3.5">
                    <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border bg-raised text-good">
                      {item.kind === 'wallet_created' ? <KeyRound className="size-3.5" /> : item.kind === 'live_loan' ? <Layers className="size-3.5" /> : <TrendingUp className="size-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-medium">{item.title}</p>
                        <span className="rounded-full bg-subtle px-2 py-0.5 text-2xs capitalize text-muted-foreground">{item.status}</span>
                      </div>
                      <p className="mt-0.5 text-sm text-muted-foreground">{item.sub}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      {item.explorerUrl && (
                        <a href={item.explorerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                          Solscan<ExternalLink className="size-3" />
                        </a>
                      )}
                      <p className="mt-0.5 text-xs text-muted-foreground tnum">{dateTime(item.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-16 text-center text-sm text-muted-foreground">No mainnet transactions yet. Buy your first real stock on Live Wallet.</p>
            )}
          </Panel>
        )
      ) : status === 'none' ? (
        <Panel className="p-6">
          <p className="text-base font-medium">No paper account yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Open a paper portfolio to try trading, borrowing, and seeing sandbox receipts here — or switch to Live Mainnet above.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={opening} onClick={async () => {
              setOpening(true);
              const r = await create(5000, 'balanced');
              setOpening(false);
              if (!r.ok) toast.error(r.message);
            }}>{opening ? 'Opening…' : 'Open $5,000 portfolio'}{!opening && <ArrowRight className="size-4" />}</Button>
            <Button asChild variant="secondary"><Link href="/live">Use Live Wallet</Link></Button>
          </div>
        </Panel>
      ) : !data ? (
        <div aria-busy><Skeleton className="h-[320px] rounded-xl" /></div>
      ) : (
        <>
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
        </>
      )}
    </div>
  );
}
