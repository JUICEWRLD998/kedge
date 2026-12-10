'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ExternalLink, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ds/dialog';
import { cn } from '@/lib/utils';
import { setTheme, useTheme } from '@/lib/app/theme';
import { usd } from '@/lib/app/fmt';
import { usePaper } from './store';
import { Notice, PageHead, Panel } from './ui';

const STARTS = [1000, 5000, 25000] as const;

type TgState = {
  configured: boolean;
  botUsername: string | null;
  linked: boolean;
  telegramUsername: string | null;
  linkCode: string | null;
  deepLink: string | null;
};

function Row({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"><div className="min-w-0 max-w-[48ch]"><p className="text-base font-medium">{title}</p><p className="mt-0.5 text-sm text-muted-foreground">{sub}</p></div>{children}</div>;
}

export function Settings() {
  const { data, create, refresh, status } = usePaper();
  const theme = useTheme();
  const router = useRouter();
  const [start, setStart] = useState<number>(data?.account.startUsd ?? 5000);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tg, setTg] = useState<TgState | null>(null);
  const [tgBusy, setTgBusy] = useState(false);

  const loadTg = useCallback(async () => {
    if (status !== 'ready') return;
    const r = await fetch('/api/telegram/link', { cache: 'no-store' }).catch(() => null);
    if (r?.ok) setTg(await r.json());
  }, [status]);

  useEffect(() => { loadTg(); }, [loadTg]);

  // 1-Tap auto-link when arriving from @kedgesentinel_bot (?tg_connect=<signed_token>)
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const token = sp.get('tg_connect');
    if (!token) return;
    window.history.replaceState({}, '', '/settings');
    setTgBusy(true);
    fetch('/api/telegram/link', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ connectToken: token }),
    })
      .then(r => r.json())
      .then(async j => {
        if (j?.ok) {
          setTg(j);
          await refresh();
          toast.success('Connected to @kedgesentinel_bot!', { description: '5-minute risk alerts and /status are now active.' });
        } else {
          toast.error(j?.message ?? 'Could not connect Telegram.');
        }
      })
      .catch(() => toast.error('Connection failed. Try again.'))
      .finally(() => setTgBusy(false));
  }, [refresh]);

  const reset = async () => {
    setBusy(true);
    const r = await create(start, 'balanced');
    setBusy(false);
    if (r.ok) { setConfirm(false); toast.success(`New balanced paper account with ${usd(start, 0)}.`); router.push('/'); }
    else toast.error(r.message);
  };

  const connectTg = async () => {
    setTgBusy(true);
    try {
      const r = await fetch('/api/telegram/link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const j = await r.json();
      if (!r.ok || !j.ok) { toast.error(j.message ?? 'Could not generate link.'); return; }
      setTg(j);
      if (j.deepLink) {
        window.open(j.deepLink, '_blank', 'noopener');
        toast.success('Opened Telegram — press Start in the bot chat to finish linking.');
      } else if (j.linkCode) {
        navigator.clipboard?.writeText(`/start ${j.linkCode}`).catch(() => {});
        toast.info(`Copied "/start ${j.linkCode}" — paste it into your Kedge Sentinel Telegram bot.`);
      }
    } finally {
      setTgBusy(false);
    }
  };

  const testTg = async () => {
    setTgBusy(true);
    try {
      const r = await fetch('/api/telegram/link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ test: true }) });
      const j = await r.json();
      if (r.ok && j.ok) toast.success('Test alert sent to your Telegram.');
      else toast.error(j.message ?? 'Could not send test alert.');
    } finally {
      setTgBusy(false);
    }
  };

  const disconnectTg = async () => {
    setTgBusy(true);
    await fetch('/api/telegram/link', { method: 'DELETE' });
    await loadTg();
    setTgBusy(false);
    toast.info('Telegram alerts disconnected.');
  };

  return (
    <div className="max-w-2xl">
      <PageHead title="Settings" />
      {status === 'none' && <div className="mb-4"><Notice tone="info">Open a paper account first. <Link href="/" className="font-medium underline">Go to Home</Link></Notice></div>}
      <Panel className="divide-y">
        <Row title="Appearance" sub="Light or dark. Remembered on this device.">
          <div role="radiogroup" aria-label="Theme" className="flex rounded-lg border p-0.5">
            {(['light', 'dark'] as const).map(t => (
              <button key={t} role="radio" aria-checked={theme === t} onClick={() => setTheme(t)} className={cn('h-8 rounded-md px-3.5 text-sm capitalize text-muted-foreground transition-colors', theme === t && 'bg-subtle text-foreground')}>{t}</button>
            ))}
          </div>
        </Row>

        <Row
          title="Telegram Sentinel alerts"
          sub={
            tg?.linked
              ? `Connected${tg.telegramUsername ? ` as @${tg.telegramUsername}` : ''}. Sends read-only risk warnings when a loan nears its sale line.`
              : 'Get instant 24/7 Telegram margin warnings and run /price, /pool, /status, and /ask commands. Non-custodial — never touches keys.'
          }
        >
          {status !== 'ready' ? (
            <span className="text-xs text-muted-foreground">Open account first</span>
          ) : tg?.linked ? (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={testTg} disabled={tgBusy}><Send className="size-3.5" />Test alert</Button>
              <Button size="sm" variant="ghost" onClick={disconnectTg} disabled={tgBusy}>Disconnect</Button>
            </div>
          ) : (
            <div className="flex flex-col items-end gap-1.5">
              <Button size="sm" onClick={connectTg} disabled={tgBusy}>
                {tgBusy ? 'Preparing…' : 'Connect Telegram'}<ExternalLink className="size-3.5" />
              </Button>
              {tg?.linkCode && !tg.deepLink && (
                <span className="font-mono text-2xs text-muted-foreground">/start {tg.linkCode}</span>
              )}
            </div>
          )}
        </Row>

        <Row title="Start over" sub="Opens a new balanced paper account (SPYX + NVDAX + GLDX + cash). Your current loans and history are left behind.">
          <div className="flex items-center gap-2">
            <div role="radiogroup" aria-label="Starting balance" className="flex rounded-lg border p-0.5">
              {STARTS.map(v => (
                <button key={v} role="radio" aria-checked={start === v} onClick={() => setStart(v)} className={cn('h-8 rounded-md px-3 text-sm tnum text-muted-foreground transition-colors', start === v && 'bg-subtle text-foreground')}>{usd(v, 0)}</button>
              ))}
            </div>
            <Button variant="secondary" onClick={() => setConfirm(true)}>Reset</Button>
          </div>
        </Row>

        <Row title="Live Wallet" sub="Create a real non-custodial Solana wallet and buy tokenized stocks on mainnet."><Link href="/live" className="text-sm font-medium text-primary hover:underline">Open</Link></Row>
        <Row title="Statements" sub="Monthly summaries and a CSV of every event."><Link href="/statements" className="text-sm font-medium text-primary hover:underline">Open</Link></Row>
        <Row title="Check a wallet" sub="Read the real SPYX in any Solana address. Read-only."><Link href="/wallet" className="text-sm font-medium text-primary hover:underline">Open</Link></Row>
      </Panel>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Start over with {usd(start, 0)}?</DialogTitle>
          <DialogDescription>This replaces your paper account. Open loans and history here will no longer be reachable.</DialogDescription>
          <div className="mt-2 flex justify-end gap-2"><Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button><Button onClick={reset} disabled={busy}>{busy ? 'Resetting…' : 'Reset account'}</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
