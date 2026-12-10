'use client';
import { useEffect, useMemo, useState } from 'react';
import { Search, ShieldCheck, ShieldAlert, ArrowUpRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { Input } from '@/components/ds/input';
import { Skeleton } from '@/components/ds/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ds/dialog';
import { cn } from '@/lib/utils';
import { micro, nano, shares, usd, usdFloor } from '@/lib/app/fmt';
import { usePaper } from './store';
import { Panel, PageHead, Notice } from './ui';

type MarketItem = {
  symbol: string;
  name: string;
  ticker: string;
  tier: 'treasury' | 'index' | 'bluechip' | 'highbeta';
  tierLabel: string;
  listingId: string;
  decimals: number;
  has247Perp: boolean;
  perpSymbol: string | null;
  risk: { aprBps: number; maxLtvOpenBps: number; maxLtvClosedBps: number; liqLtvBps: number; targetLtvBps: number };
  maxLtvNowBps: number;
  marketState: 'open' | 'closed';
  anchor: { ok: boolean; priceNano?: string; method?: string; code?: string; detail?: string };
  spotPriceNano: string | null;
  driftBps: number | null;
};

type BuyOnlyItem = { symbol: string; name: string; listingId: string; chain: string; decimals: number };

type QuotePreview = {
  ok: boolean;
  source?: string;
  quotePriceNano?: string;
  anchorPriceNano?: string | null;
  feeMicro?: string;
  estSharesUnits?: string;
  estProceedsMicro?: string;
  guardOk?: boolean;
  guardOverBps?: number;
  message?: string;
};

const TIERS = [
  { id: 'all', label: 'All credit-eligible' },
  { id: 'index', label: 'Indices & Gold' },
  { id: 'bluechip', label: 'Blue-Chip Tech' },
  { id: 'highbeta', label: 'High-Beta' },
  { id: 'treasury', label: 'US Treasury' },
] as const;

export function Markets() {
  const { data, status, create, trade, ramp } = usePaper();
  const [tier, setTier] = useState<string>('all');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [curated, setCurated] = useState<MarketItem[]>([]);
  const [buyOnly, setBuyOnly] = useState<BuyOnlyItem[]>([]);
  const [selected, setSelected] = useState<{ symbol: string; name: string; listingId: string; creditEligible: boolean; anchorNano: string | null; maxLtvNowBps: number; aprBps: number } | null>(null);
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [raw, setRaw] = useState('500');
  const [quote, setQuote] = useState<QuotePreview | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openingAcc, setOpeningAcc] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [onrampBusy, setOnrampBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/markets${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`, { cache: 'no-store' });
        const j = await res.json();
        setCurated(j.curated ?? []);
        setBuyOnly(j.buyOnly ?? []);
      } finally {
        setLoading(false);
      }
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q]);

  const holdingsBySym = useMemo(() => {
    const m = new Map<string, { free: number; pledged: number }>();
    for (const h of data?.holdings ?? []) {
      m.set(h.symbol.toUpperCase(), { free: shares(h.freeUnits), pledged: shares(h.pledgedUnits) });
    }
    return m;
  }, [data?.holdings]);

  const filtered = useMemo(
    () => (tier === 'all' ? curated : curated.filter(c => c.tier === tier)),
    [curated, tier],
  );

  // Live Gateway quote check whenever dialog inputs change
  useEffect(() => {
    if (!selected) { setQuote(null); return; }
    const val = Number(raw);
    if (!Number.isFinite(val) || val <= 0) { setQuote(null); return; }
    const id = setTimeout(async () => {
      setQuoting(true);
      try {
        const params = new URLSearchParams({
          symbol: selected.symbol,
          side,
          listingId: selected.listingId,
          ...(side === 'buy' ? { amount: val.toFixed(2) } : { shares: val.toFixed(8) }),
        });
        const r = await fetch(`/api/paper/trade?${params}`, { cache: 'no-store' });
        setQuote(await r.json());
      } catch {
        setQuote(null);
      } finally {
        setQuoting(false);
      }
    }, 220);
    return () => clearTimeout(id);
  }, [selected, side, raw]);

  const ownCash = micro(data?.account.ownCashMicro ?? data?.account.cashMicro ?? '0');
  const totalCash = micro(data?.account.cashMicro ?? '0');
  const selHeld = selected ? (holdingsBySym.get(selected.symbol) ?? { free: 0, pledged: 0 }) : { free: 0, pledged: 0 };

  const openOrder = (item: { symbol: string; name: string; listingId: string; creditEligible: boolean; anchorNano: string | null; maxLtvNowBps: number; aprBps: number }, initialSide: 'buy' | 'sell' = 'buy') => {
    setSelected(item);
    setSide(initialSide);
    setRaw(initialSide === 'buy' ? String(Math.min(500, Math.max(10, Math.floor(ownCash)))) : '');
    setErr(null);
  };

  const executeTrade = async (bypassGuard = false) => {
    if (!selected) return;
    setBusy(true); setErr(null);
    const val = Number(raw);
    const r = await trade({
      symbol: selected.symbol,
      side,
      listingId: selected.listingId,
      ...(side === 'buy' ? { amount: val.toFixed(2) } : { shares: val.toFixed(8) }),
      bypassGuard,
    });
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    toast.success(
      side === 'buy' ? `Bought ${selected.symbol}` : `Sold ${selected.symbol}`,
      { description: `Priced via ${r.source === 'gateway-quote' ? 'live True Markets quote' : 'anchored estimate'}.` },
    );
    setSelected(null);
  };

  const testOnramp = async () => {
    setOnrampBusy(true);
    const r = await ramp({ direction: 'onramp', provider: 'coinbase', amount: '100' });
    setOnrampBusy(false);
    if (!r.ok) { toast.error(r.message); return; }
    if (r.redirectUrl) {
      toast.success('Live True Markets On-Ramp link created', {
        description: String(r.note ?? ''),
        action: { label: 'Open link', onClick: () => window.open(String(r.redirectUrl), '_blank', 'noopener') },
      });
    } else {
      toast.info('Gateway On-Ramp preview', { description: String(r.note ?? '') });
    }
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHead
          title="Markets"
          sub="Buy tokenized US stocks, gold, and T-bills with Anchored Price Protection, then borrow against them without selling."
        />
        <div className="flex items-center gap-2">
          <div className="rounded-lg border bg-card px-3.5 py-2 text-right">
            <p className="text-2xs uppercase tracking-wider text-muted-foreground">Investable cash</p>
            <p className="text-sm font-semibold tnum">{usdFloor(ownCash)}{totalCash > ownCash && <span className="ml-1 text-xs font-normal text-muted-foreground">({usdFloor(totalCash)} total)</span>}</p>
          </div>
          <Button variant="secondary" onClick={testOnramp} disabled={onrampBusy} className="h-11">
            {onrampBusy ? 'Opening…' : 'Fund via Ramp'}<ArrowUpRight className="size-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {TIERS.map(t => (
            <button key={t.id} onClick={() => setTier(t.id)}
              className={cn('h-8 rounded-full border px-3 text-xs font-medium transition-colors',
                tier === t.id ? 'border-primary/60 bg-primary/10 text-foreground' : 'bg-card text-muted-foreground hover:text-foreground')}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search 2,000+ stocks (NVDA, QQQ…)" className="h-9 pl-9 text-sm" />
        </div>
      </div>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-48 rounded-xl" />)}</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map(item => {
            const held = holdingsBySym.get(item.symbol) ?? { free: 0, pledged: 0 };
            const px = item.anchor.ok && item.anchor.priceNano ? nano(item.anchor.priceNano) : null;
            const driftAbs = item.driftBps != null ? Math.abs(item.driftBps) : null;
            const highDrift = driftAbs != null && driftAbs > 150;
            return (
              <Panel key={item.symbol} className="flex flex-col justify-between p-4 transition-colors hover:border-foreground/15">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-semibold">{item.symbol}</span>
                        <span className="rounded-full bg-subtle px-2 py-0.5 text-2xs font-medium text-muted-foreground">{item.tierLabel}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">{item.name}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-semibold tnum">{px ? usd(px) : 'Paused'}</p>
                      <p className="text-2xs text-muted-foreground">{item.has247Perp ? `Perp: ${item.perpSymbol}` : 'NYSE hours only'}</p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border bg-background/60 p-2.5 text-xs">
                    <div>
                      <p className="text-2xs text-muted-foreground">Limit now</p>
                      <p className="mt-0.5 font-medium tnum">{item.maxLtvNowBps > 0 ? `${item.maxLtvNowBps / 100}% LTV` : 'Open only'}</p>
                    </div>
                    <div>
                      <p className="text-2xs text-muted-foreground">Borrow APR</p>
                      <p className="mt-0.5 font-medium tnum">{item.risk.aprBps / 100}%</p>
                    </div>
                    <div>
                      <p className="text-2xs text-muted-foreground">Pool drift</p>
                      <p className={cn('mt-0.5 font-medium tnum', highDrift ? 'text-warn' : 'text-good')}>
                        {item.driftBps != null ? `${item.driftBps > 0 ? '+' : ''}${(item.driftBps / 100).toFixed(2)}%` : 'Anchored'}
                      </p>
                    </div>
                  </div>

                  {(held.free > 0 || held.pledged > 0) && (
                    <p className="mt-2.5 text-xs text-muted-foreground tnum">
                      Owned: <span className="text-foreground font-medium">{held.free.toFixed(4)} free</span>
                      {held.pledged > 0 && ` · ${held.pledged.toFixed(4)} pledged`}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex gap-2">
                  <Button size="sm" className="flex-1 active:scale-[0.98]" onClick={() => openOrder({
                    symbol: item.symbol, name: item.name, listingId: item.listingId, creditEligible: item.maxLtvNowBps > 0,
                    anchorNano: item.anchor.priceNano ?? null, maxLtvNowBps: item.maxLtvNowBps, aprBps: item.risk.aprBps,
                  }, 'buy')}>Buy</Button>
                  {held.free > 0 && (
                    <Button size="sm" variant="secondary" className="flex-1" onClick={() => openOrder({
                      symbol: item.symbol, name: item.name, listingId: item.listingId, creditEligible: item.maxLtvNowBps > 0,
                      anchorNano: item.anchor.priceNano ?? null, maxLtvNowBps: item.maxLtvNowBps, aprBps: item.risk.aprBps,
                    }, 'sell')}>Sell</Button>
                  )}
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {buyOnly.length > 0 && (
        <Panel className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-medium">More True Markets Stocks (Buy &amp; Hold Only)</h2>
              <p className="text-xs text-muted-foreground">Live from True Markets catalog. No 24/7 perp anchor yet, so Kedge refuses weekend lending against them.</p>
            </div>
            <span className="rounded-full border px-2.5 py-0.5 text-2xs text-muted-foreground">Tier 4</span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {buyOnly.map(b => (
              <div key={b.listingId} className="flex items-center justify-between rounded-lg border bg-background/60 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{b.symbol}</p>
                  <p className="truncate text-xs text-muted-foreground">{b.name}</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => openOrder({
                  symbol: b.symbol, name: b.name, listingId: b.listingId, creditEligible: false, anchorNano: null, maxLtvNowBps: 0, aprBps: 0,
                }, 'buy')}>Buy</Button>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <Dialog open={!!selected} onOpenChange={o => !o && !busy && setSelected(null)}>
        <DialogContent className="sm:max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:translate-y-0 max-sm:max-w-full max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{side === 'buy' ? 'Buy' : 'Sell'} {selected.symbol}</DialogTitle>
                <DialogDescription>{selected.name} · {selected.creditEligible ? `Eligible for up to ${selected.maxLtvNowBps / 100}% LTV credit` : 'Buy & hold only (not weekend-credit eligible)'}</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-subtle p-1">
                {(['buy', 'sell'] as const).map(s => (
                  <button key={s} onClick={() => { setSide(s); setErr(null); setRaw(s === 'buy' ? '250' : selHeld.free > 0 ? selHeld.free.toFixed(4) : ''); }}
                    className={cn('h-8 rounded-md text-xs font-medium capitalize transition-colors', side === s ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground')}>
                    {s}
                  </button>
                ))}
              </div>
              <div>
                <label className="text-xs text-muted-foreground">{side === 'buy' ? 'Amount (USD)' : `Shares (${selected.symbol})`}</label>
                <div className="mt-1 flex items-baseline gap-1.5 border-b pb-2 focus-within:border-primary/60">
                  {side === 'buy' && <span className="text-2xl font-semibold text-muted-foreground">$</span>}
                  <input autoFocus inputMode="decimal" value={raw} onChange={e => { setErr(null); setRaw(e.target.value.replace(/[^0-9.]/g, '')); }}
                    placeholder="0.00" className="w-full bg-transparent text-2xl font-semibold outline-none tnum" />
                  {side === 'sell' && selHeld.free > 0 && (
                    <button onClick={() => setRaw(selHeld.free.toFixed(8))} className="rounded border px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground">Max</button>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground tnum">
                  {side === 'buy' ? `Investable cash: ${usdFloor(ownCash)} (borrowed USDC cannot buy stocks — Rule R6)` : `Free shares: ${selHeld.free.toFixed(6)} ${selected.symbol}`}
                </p>
              </div>

              {quote && quote.ok && (
                <div className="rounded-lg border bg-background/60 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Live venue quote</span>
                    <span className="font-medium tnum">{quote.quotePriceNano ? usd(nano(quote.quotePriceNano)) : '—'}</span>
                  </div>
                  {quote.anchorPriceNano && (
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="text-muted-foreground">Kedge perp anchor</span>
                      <span className="font-medium tnum">{usd(nano(quote.anchorPriceNano))}</span>
                    </div>
                  )}
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="text-muted-foreground">{side === 'buy' ? 'Est. shares' : 'Est. proceeds'}</span>
                    <span className="font-medium tnum">
                      {side === 'buy' && quote.estSharesUnits ? `${shares(quote.estSharesUnits).toFixed(5)} ${selected.symbol}` : quote.estProceedsMicro ? usd(micro(quote.estProceedsMicro)) : '—'}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5 border-t pt-2">
                    {quote.guardOk ? (
                      <><ShieldCheck className="size-3.5 text-good" /><span className="text-good">Anchored Price Guard passed ({quote.source === 'gateway-quote' ? 'live Gateway quote' : 'estimated'})</span></>
                    ) : (
                      <><ShieldAlert className="size-3.5 text-bad" /><span className="text-bad">Quote is {((quote.guardOverBps ?? 0) / 100).toFixed(2)}% over fair anchor — buy paused (R13)</span></>
                    )}
                  </div>
                </div>
              )}

              {err && <Notice tone="bad">{err}</Notice>}

              <DialogFooter className="gap-2">
                <Button variant="ghost" onClick={() => setSelected(null)} disabled={busy || openingAcc}>Cancel</Button>
                {status === 'none' ? (
                  <Button
                    disabled={openingAcc}
                    onClick={async () => {
                      setOpeningAcc(true);
                      const r = await create(5000, 'balanced');
                      setOpeningAcc(false);
                      if (r.ok) toast.success('Paper portfolio opened ($5,000, incl. $500 USDC). You can trade now.');
                      else toast.error(r.message);
                    }}
                  >
                    {openingAcc ? 'Opening…' : 'Open $5,000 account to trade'}
                  </Button>
                ) : (
                  <Button onClick={() => executeTrade(false)} disabled={busy || quoting || !Number(raw)} className="active:scale-[0.98]">
                    {busy ? 'Executing…' : side === 'buy' ? `Buy ${selected.symbol}` : `Sell ${selected.symbol}`}
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
