'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ds/button';
import { micro, nano, shares, usd, usdFloor } from '@/lib/app/fmt';
import { Notice, PageHead, Panel, Stat } from './ui';

type WalletHolding = {
  symbol: string;
  name: string;
  tierLabel: string;
  units: string;
  decimals: number;
  priceNano: string | null;
  paused: boolean;
  valueMicro: string;
  maxMicro: string;
  maxLtvBps: number;
};

type Out =
  | {
      ok: true;
      at: string;
      marketState?: 'open' | 'closed';
      holdings?: WalletHolding[];
      totalValueMicro?: string;
      totalMaxMicro?: string;
      units: string;
      valueMicro?: string;
      maxMicro?: string;
      anchorNano?: string;
      paused?: boolean;
    }
  | { ok: false; message: string };

/** Read-only: paste any Solana address to scan ALL 12 supported tokenized stock mints and see total Kedge borrowing power. */
export function Wallet() {
  const [addr, setAddr] = useState('');
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Out | null>(null);
  const [asked, setAsked] = useState('');

  const check = async () => {
    const address = addr.trim();
    if (!address || busy) return;
    setBusy(true);
    setOut(null);
    try {
      const r = await fetch('/api/wallet', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address }) });
      setOut(await r.json());
      setAsked(address);
    } catch {
      setOut({ ok: false, message: 'No connection. Try again.' });
    }
    setBusy(false);
  };

  const holdings = out?.ok ? (out.holdings ?? []) : [];

  return (
    <div className="max-w-2xl">
      <PageHead
        title="Check a wallet"
        sub="Paste any Solana address to scan all 12 supported tokenized stocks, gold, and T-bills (SPYX, NVDAX, AAPLX, GLDX, TSLAX, and more) and preview your borrowing power."
      />
      <Panel className="p-5">
        <form onSubmit={e => { e.preventDefault(); check(); }} className="flex flex-col gap-3 sm:flex-row">
          <input value={addr} onChange={e => setAddr(e.target.value)} placeholder="Solana address" aria-label="Solana address" spellCheck={false} autoComplete="off" maxLength={60}
            className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3.5 font-mono text-sm outline-none placeholder:font-sans placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
          <Button type="submit" className="h-11 px-5" disabled={busy || !addr.trim()}>{busy ? 'Scanning 12 mints…' : 'Check'}</Button>
        </form>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Read-only public Solana RPC scan (SPL Token &amp; Token-2022). Never asks for a key or signature. Want to buy real stocks? <Link href="/live" className="font-medium text-primary hover:underline">Open Live Wallet</Link>.
        </p>
      </Panel>

      <div className="mt-4" aria-live="polite">
        {out && !out.ok && <Notice tone="bad">{out.message}</Notice>}
        {out?.ok && (
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
              <p className="truncate font-mono text-xs text-muted-foreground">{asked}</p>
              <span className="rounded-full bg-subtle px-2 py-0.5 text-2xs text-muted-foreground">NYSE {out.marketState ?? 'closed'}</span>
            </div>

            {holdings.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted-foreground">
                This Solana address holds none of Kedge&apos;s 12 supported tokenized stocks (SPYX, GLDX, NVDAX, AAPLX, MSFTX, AMZNX, GOOGLX, METAX, TSLAX, COINX, PLTRX, SGOVX).
              </p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-6 border-b p-5 sm:grid-cols-3">
                  <Stat label="Stocks found" value={`${holdings.length} asset${holdings.length === 1 ? '' : 's'}`} />
                  <Stat label="Total value" value={usd(micro(out.totalValueMicro ?? out.valueMicro))} />
                  <Stat label="Total borrow power" value={usdFloor(micro(out.totalMaxMicro ?? out.maxMicro))} sub={`NYSE ${out.marketState ?? 'closed'} limits`} />
                </dl>
                <div className="divide-y px-5">
                  {holdings.map(h => (
                    <div key={h.symbol} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{h.symbol}</span>
                          <span className="rounded-full bg-subtle px-2 py-0.5 text-2xs text-muted-foreground">{h.tierLabel}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground tnum">
                          {shares(h.units).toFixed(4)} {h.symbol}{h.priceNano ? ` · ${usd(nano(h.priceNano))}/sh` : ' · pricing paused'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium tnum">{h.paused ? '—' : usd(micro(h.valueMicro))}</p>
                        <p className="text-xs text-primary tnum">
                          {h.paused ? 'Paused' : h.maxLtvBps > 0 ? `Up to ${usdFloor(micro(h.maxMicro))} (${h.maxLtvBps / 100}%)` : 'Open hours only'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
