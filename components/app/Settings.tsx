'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ds/dialog';
import { cn } from '@/lib/utils';
import { setTheme, useTheme } from '@/lib/app/theme';
import { usd } from '@/lib/app/fmt';
import { usePaper } from './store';
import { Notice, PageHead, Panel } from './ui';

const STARTS = [1000, 5000, 25000] as const;

function Row({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"><div className="min-w-0 max-w-[48ch]"><p className="text-base font-medium">{title}</p><p className="mt-0.5 text-sm text-muted-foreground">{sub}</p></div>{children}</div>;
}

export function Settings() {
  const { data, create, status } = usePaper();
  const theme = useTheme();
  const router = useRouter();
  const [start, setStart] = useState<number>(data?.account.startUsd ?? 5000);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const reset = async () => {
    setBusy(true);
    const r = await create(start);
    setBusy(false);
    if (r.ok) { setConfirm(false); toast.success(`New paper account with ${usd(start, 0)} of SPYX.`); router.push('/'); }
    else toast.error(r.message);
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
        <Row title="Start over" sub="Opens a new paper account with a fresh balance of SPYX. Your loans and history in this one are left behind.">
          <div className="flex items-center gap-2">
            <div role="radiogroup" aria-label="Starting balance" className="flex rounded-lg border p-0.5">
              {STARTS.map(v => (
                <button key={v} role="radio" aria-checked={start === v} onClick={() => setStart(v)} className={cn('h-8 rounded-md px-3 text-sm tnum text-muted-foreground transition-colors', start === v && 'bg-subtle text-foreground')}>{usd(v, 0)}</button>
              ))}
            </div>
            <Button variant="secondary" onClick={() => setConfirm(true)}>Reset</Button>
          </div>
        </Row>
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
