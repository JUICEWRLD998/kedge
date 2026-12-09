import type { ReactNode, HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Panel({ className, children, ...p }: { className?: string; children: ReactNode } & HTMLAttributes<HTMLElement>) {
  return <section className={cn('rounded-xl border bg-card', className)} {...p}>{children}</section>;
}
export function PanelHead({ title, action, sub }: { title: ReactNode; action?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 pt-4">
      <div><h2 className="text-base font-medium">{title}</h2>{sub && <p className="mt-0.5 text-sm text-muted-foreground">{sub}</p>}</div>
      {action}
    </div>
  );
}
export function Stat({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 truncate text-lg font-medium tnum">{value}</dd>
      {sub && <dd className="mt-0.5 text-xs text-muted-foreground tnum">{sub}</dd>}
    </div>
  );
}
export function PageHead({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{sub && <p className="mt-1 text-base text-muted-foreground">{sub}</p>}</div>
      {action}
    </div>
  );
}
export function Notice({ tone = 'warn', children }: { tone?: 'warn' | 'bad' | 'info'; children: ReactNode }) {
  const c = tone === 'bad' ? 'border-bad/30 bg-bad-soft text-bad' : tone === 'info' ? 'border-border bg-subtle/60 text-foreground' : 'border-warn/30 bg-warn-soft text-warn';
  return <div role="status" className={cn('rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed', c)}>{children}</div>;
}
