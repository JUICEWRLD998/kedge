'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUp, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ds/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ds/dialog';
import { cn } from '@/lib/utils';
import { usePaper } from './store';

type Turn = { role: 'user' | 'assistant'; content: string; draft?: { amountUsd: number; symbol?: string } | null };

const SUGGEST = [
  'How much can I borrow right now?',
  'What is NVDAX\u2019s weekend limit right now?',
  'How much liquidity is in the Earn Pool?',
  'What happens if the market drops 20%?',
];

/** Ask Kedge: a side sheet. Answers come from read-only tools on the user's own account; it can draft a loan but never opens one. */
export function Assistant() {
  const { status } = usePaper();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [turns, busy]);
  if (status !== 'ready') return null;

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    const history = turns.map(t => ({ role: t.role, content: t.content }));
    setTurns(t => [...t, { role: 'user', content: question }]); setText(''); setBusy(true);
    try {
      const r = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question, history }) });
      const j = await r.json();
      setTurns(t => [...t, { role: 'assistant', content: j.ok ? j.answer : j.message, draft: j.ok ? j.draft : null }]);
    } catch {
      setTurns(t => [...t, { role: 'assistant', content: 'No connection. Try again.' }]);
    }
    setBusy(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" className="gap-1.5" aria-label="Ask Kedge"><MessageSquare className="size-3.5 text-primary" strokeWidth={1.75} /><span className="hidden sm:inline">Ask Kedge</span></Button>
      </DialogTrigger>
      <DialogContent
        className="top-0 right-0 left-auto flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-y-0 border-r-0 p-0 sm:max-w-[420px]">
        <div className="border-b px-5 py-4 pr-12">
          <DialogTitle className="text-base font-medium">Ask Kedge</DialogTitle>
          <DialogDescription className="mt-0.5 text-sm">Answers use your account and today's prices.</DialogDescription>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" aria-live="polite">
          {turns.length === 0 ? (
            <div>
              <p className="text-sm text-muted-foreground">Ask about a loan, the price, or what a fall would do.</p>
              <div className="mt-4 flex flex-col gap-2">
                {SUGGEST.map(s => (
                  <button key={s} type="button" onClick={() => send(s)} className="rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-subtle active:scale-[0.99]">{s}</button>
                ))}
              </div>
            </div>
          ) : (
            <ul className="space-y-4">
              {turns.map((t, i) => (
                <li key={i} className={cn('flex flex-col gap-2', t.role === 'user' ? 'items-end' : 'items-start')}>
                  <p className={cn('max-w-[88%] whitespace-pre-wrap text-sm leading-relaxed', t.role === 'user' ? 'rounded-2xl rounded-br-md bg-subtle px-3.5 py-2' : 'text-foreground')}>{t.content}</p>
                  {t.draft && (
                    <Link href={`/borrow?amount=${t.draft.amountUsd}${t.draft.symbol ? `&symbol=${t.draft.symbol}` : ''}`} onClick={() => setOpen(false)}
                      className="inline-flex h-9 items-center rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-transform active:scale-[0.98]">
                      Review ${t.draft.amountUsd.toLocaleString('en-US')}{t.draft.symbol ? ` (${t.draft.symbol})` : ''} on Borrow
                    </Link>
                  )}
                </li>
              ))}
              {busy && <li className="text-sm text-muted-foreground">Checking your numbers…</li>}
              <div ref={end} />
            </ul>
          )}
        </div>

        <form className="border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" onSubmit={e => { e.preventDefault(); send(text); }}>
          <div className="flex items-center gap-2">
            <input value={text} onChange={e => setText(e.target.value)} maxLength={400} placeholder="Ask a question" aria-label="Your question"
              className="h-10 min-w-0 flex-1 rounded-lg border bg-card px-3 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
            <Button type="submit" size="icon" className="size-10 shrink-0" disabled={busy || !text.trim()} aria-label="Send"><ArrowUp className="size-4" /></Button>
          </div>
          <p className="mt-2 text-2xs text-muted-foreground">Paper money. Explains Kedge's rules and your numbers. Not financial advice.</p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
