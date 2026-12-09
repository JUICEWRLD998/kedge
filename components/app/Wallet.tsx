'use client';
import { useState } from 'react';
import { Button } from '@/components/ds/button';
import { micro, pct, sharesText, usd, usdFloor, nano } from '@/lib/app/fmt';
import { Notice, PageHead, Panel, Stat } from './ui';

type Out = { ok: true; units: string; valueMicro?: string; maxMicro?: string; anchorNano?: string; marketState?: 'open' | 'closed'; paused?: boolean; at: string } | { ok: false; message: string };

/** Read-only: paste any Solana address, see its real SPYX and what Kedge would lend against it. No keys, nothing is lent. */
export function Wallet() {
  const [addr, setAddr] = useState('');
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Out | null>(null);
  const [asked, setAsked] = useState('');
  const check = async () => {
    const address = addr.trim(); if (!address || busy) return;
    setBusy(true); setOut(null);
    try {
      const r = await fetch('/api/wallet', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address }) });
      setOut(await r.json()); setAsked(address);
    } catch { setOut({ ok: false, message: 'No connection. Try again.' }); }
    setBusy(false);
  };
  return (
    <div className="max-w-2xl">
      <PageHead title="Check a wallet" sub="Paste a Solana address to see the SPYX it holds and what Kedge would lend against it." />
      <Panel className="p-5">
        <form onSubmit={e => { e.preventDefault(); check(); }} className="flex flex-col gap-3 sm:flex-row">
          <input value={addr} onChange={e => setAddr(e.target.value)} placeholder="Solana address" aria-label="Solana address" spellCheck={false} autoComplete="off" maxLength={60}
            className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3.5 font-mono text-sm outline-none placeholder:font-sans placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
          <Button type="submit" className="h-11 px-5" disabled={busy || !addr.trim()}>{busy ? 'Reading…' : 'Check'}</Button>
        </form>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Read-only. Kedge asks the public Solana network for the balance. It never asks for a key or a signature, and nothing is lent.</p>
      </Panel>
      <div className="mt-4" aria-live="polite">
        {out && !out.ok && <Notice tone="bad">{out.message}</Notice>}
        {out?.ok && (
          <Panel>
            <p className="truncate border-b px-5 py-3 font-mono text-xs text-muted-foreground">{asked}</p>
            {out.units === '0' ? <p className="px-5 py-10 text-center text-sm text-muted-foreground">This address holds no SPYX.</p> : out.paused ? (
              <div className="p-5"><p className="text-lg font-medium tnum">{sharesText(out.units)}</p><div className="mt-3"><Notice>Pricing is paused right now, so Kedge cannot value this. Try again shortly.</Notice></div></div>
            ) : (
              <dl className="grid grid-cols-2 gap-6 p-5 sm:grid-cols-3">
                <Stat label="SPYX held" value={sharesText(out.units)} />
                <Stat label="Worth" value={usd(micro(out.valueMicro))} sub={`at ${usd(nano(out.anchorNano))}`} />
                <Stat label="Kedge would lend up to" value={usdFloor(micro(out.maxMicro))} sub={`${out.marketState === 'closed' ? 'NYSE closed' : 'NYSE open'} limit`} />
              </dl>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
