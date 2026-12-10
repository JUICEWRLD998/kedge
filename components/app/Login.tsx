'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, KeyRound, ShieldCheck, Layers, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { cn } from '@/lib/utils';
import { getOrCreateBrowserKey, hasBrowserKey } from '@/lib/signer/browser';
import { usePaper } from './store';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { Panel } from './ui';

export function Login() {
  const { status, create } = usePaper();
  const router = useRouter();
  const [tab, setTab] = useState<'live' | 'paper'>('live');
  const [localPub, setLocalPub] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    hasBrowserKey().then(setLocalPub).catch(() => {});
  }, []);

  const signInLive = async () => {
    setBusy(true);
    try {
      const { pubHex } = await getOrCreateBrowserKey();
      setLocalPub(pubHex);
      const r = await fetch('/api/live/wallet', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ signerPublicKey: pubHex }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) {
        toast.error(j.message ?? 'Could not connect Live Wallet.');
        return;
      }
      toast.success(j.reconnected ? 'Signed back into your Live Wallet' : 'Real Solana wallet created');
      router.push('/live');
    } catch (e: any) {
      toast.error(String(e?.message ?? 'Browser signing key unavailable.'));
    } finally {
      setBusy(false);
    }
  };

  const startPaper = async (mode: 'balanced' | 'cash') => {
    setBusy(true);
    const r = await create(5000, mode);
    setBusy(false);
    if (!r.ok) { toast.error(r.message); return; }
    toast.success('Paper Sandbox ready');
    router.push('/');
  };

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div className="hairline-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" aria-hidden />
      <header className="relative mx-auto flex max-w-[1120px] items-center justify-between px-5 pt-5 lg:px-8">
        <Link href="/" aria-label="Kedge home"><Logo /></Link>
        <ThemeToggle />
      </header>

      <div className="relative mx-auto flex min-h-[calc(100dvh-72px)] max-w-md flex-col justify-center px-5 py-10">
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Sign in to Kedge</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            No passwords or seed phrases. Sign in with your non-custodial device key, or explore with a paper portfolio.
          </p>
        </div>

        <Panel className="mt-6 p-5 sm:p-6">
          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-subtle p-1">
            <button
              onClick={() => setTab('live')}
              className={cn('flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors',
                tab === 'live' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground')}
            >
              <KeyRound className="size-4" />Live Wallet
            </button>
            <button
              onClick={() => setTab('paper')}
              className={cn('flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors',
                tab === 'paper' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground')}
            >
              <Layers className="size-4" />Paper Sandbox
            </button>
          </div>

          {tab === 'live' ? (
            <div className="mt-5">
              <div className="rounded-lg border bg-background/60 p-3.5 text-xs leading-relaxed text-muted-foreground">
                <div className="flex items-center gap-2 font-medium text-foreground">
                  <ShieldCheck className="size-4 text-good" />
                  {localPub ? 'Device signing key detected on this browser' : 'Non-custodial browser key (P-256)'}
                </div>
                <p className="mt-1.5">
                  {localPub
                    ? 'Your non-extractable key is stored securely in this browser. Reconnect in one tap to access your real Solana wallet and balances.'
                    : 'Kedge creates a hardware-isolated P-256 key inside your browser and registers a real Solana wallet on True Markets Gateway. Your key never leaves your device.'}
                </p>
              </div>
              <Button size="lg" className="mt-5 h-11 w-full active:scale-[0.98]" onClick={signInLive} disabled={busy}>
                {busy ? 'Connecting…' : localPub ? 'Sign in with Device Key' : 'Create Non-Custodial Wallet'}
                {!busy && <ArrowRight className="size-4" />}
              </Button>
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Gas is sponsored by True Markets. Buy real tokenized US stocks on Solana mainnet.
              </p>
            </div>
          ) : (
            <div className="mt-5 grid gap-3">
              {status === 'ready' ? (
                <Button asChild size="lg" className="h-11 w-full">
                  <Link href="/">Continue to your Paper Portfolio<ArrowRight className="size-4" /></Link>
                </Button>
              ) : (
                <>
                  <Button size="lg" className="h-11 w-full active:scale-[0.98]" onClick={() => startPaper('balanced')} disabled={busy}>
                    {busy ? 'Opening…' : 'Start with $5,000 Balanced Portfolio'}{!busy && <ArrowRight className="size-4" />}
                  </Button>
                  <Button size="lg" variant="secondary" className="h-11 w-full" onClick={() => startPaper('cash')} disabled={busy}>
                    Start with $5,000 USDC Cash
                  </Button>
                </>
              )}
              <a
                href="https://t.me/kedgesentinel_bot"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border text-sm font-medium text-muted-foreground transition-colors hover:bg-subtle hover:text-foreground"
              >
                <Send className="size-3.5" />Reconnect via @kedgesentinel_bot
              </a>
            </div>
          )}
        </Panel>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          New to Kedge? <Link href="/how" className="font-medium text-foreground underline">Learn how it works in plain English</Link>
        </p>
      </div>
    </div>
  );
}
