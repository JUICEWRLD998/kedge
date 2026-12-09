'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ds/button';
import { cn } from '@/lib/utils';
import { buildNotices } from '@/lib/app/notices';
import { ago } from '@/lib/app/fmt';
import { useNow, usePaper } from './store';

const KEY = 'kedge-seen-notices';
const readSeen = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]')); } catch { return new Set(); } };

/** Bell with an unread dot. The list is derived from the account (lib/app/notices.ts); "seen" is remembered in this browser only. */
export function Notifications() {
  const { data, status } = usePaper();
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { setSeen(readSeen()); }, []);
  const list = useMemo(() => (data ? buildNotices(data, now) : []), [data, now]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (status !== 'ready') return null;
  const unread = list.filter(n => !seen.has(n.id)).length;
  const toggle = () => {
    setOpen(o => !o);
    if (open && list.length) { const all = new Set([...seen, ...list.map(n => n.id)]); setSeen(all); localStorage.setItem(KEY, JSON.stringify([...all].slice(-200))); }
  };
  return (
    <div ref={box} className="relative">
      <Button variant="ghost" size="icon" className="relative size-9 text-muted-foreground hover:text-foreground" aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'} aria-expanded={open} onClick={toggle}>
        <Bell className="size-4" />
        {unread > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-primary ring-2 ring-background" aria-hidden />}
      </Button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 top-11 z-50 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-card shadow-[var(--shadow-card)]">
          <p className="border-b px-4 py-3 text-sm font-medium">Notifications</p>
          {list.length === 0 ? <p className="px-4 py-10 text-center text-sm text-muted-foreground">Nothing to tell you. We will say when a loan needs you.</p> : (
            <ul className="max-h-[60vh] divide-y overflow-y-auto">
              {list.map(n => {
                const body = (
                  <div className="flex gap-3 px-4 py-3">
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.tone === 'bad' ? 'bg-bad' : n.tone === 'warn' ? 'bg-warn' : 'bg-muted-foreground/40')} aria-hidden />
                    <div className="min-w-0"><p className="text-sm font-medium">{n.title}{!seen.has(n.id) && <span className="sr-only"> (new)</span>}</p><p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{n.body}</p><p className="mt-1 text-xs text-muted-foreground">{ago(n.at, now)}</p></div>
                  </div>
                );
                return <li key={n.id}>{n.href ? <Link href={n.href} onClick={() => setOpen(false)} className="block transition-colors hover:bg-subtle/60">{body}</Link> : body}</li>;
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
