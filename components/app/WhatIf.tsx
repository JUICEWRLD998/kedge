'use client';
import { useEffect, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { Slider } from '@/components/ds/slider';
import { Skeleton } from '@/components/ds/skeleton';
import { cn } from '@/lib/utils';
import { HealthRail, HealthBadge } from './HealthRail';
import { Notice, Panel, PanelHead } from './ui';
import { micro, nano, pct, sharesText, usd } from '@/lib/app/fmt';
import type { StressResult } from '@/lib/app/types';

async function post<T>(url: string, body: unknown): Promise<T | { ok: false; message: string }> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return await r.json();
  } catch { return { ok: false, message: 'No connection. Try again.' }; }
}

const LIMIT = 3500;

/** "What if Monday opens down X%?" Instant, from today's real price and the same rules as a real loan. Writes nothing. */
export function StressPanel({ loanId }: { loanId?: string }) {
  return (
    <Panel>
      <PanelHead title="Stress test" sub="Drag to see what a fall at Monday's open would do to this loan. Nothing here is saved." />
      <div className="p-5"><StressBody loanId={loanId} /></div>
    </Panel>
  );
}

/* ---------------------------------------------------------------- stress */

function StressBody({ loanId }: { loanId?: string }) {
  const [data, setData] = useState<StressResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [i, setI] = useState(10);
  useEffect(() => {
    let live = true;
    post<StressResult>('/api/paper/stress', { loanId }).then(r => {
      if (!live) return;
      if (r.ok) { setData(r); const s = r.saleAtDropBps; setI(s != null ? Math.max(0, s / 200 - 4) : 10); } else setErr(r.message);
    });
    return () => { live = false; };
  }, [loanId]);

  if (err) return <Notice tone="info">{err}</Notice>;
  if (!data) return <div aria-busy className="space-y-4"><Skeleton className="h-10 w-48" /><Skeleton className="h-3 w-full" /><Skeleton className="h-24 w-full rounded-lg" /></div>;
  const p = data.points[i];
  const liq = data.loan.liqThresholdBps;
  const start = nano(data.startAnchorNano);
  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
      <div>
        <p className="text-sm text-muted-foreground">Monday opens</p>
        <div className="mt-1 flex items-baseline gap-3">
          <NumberFlow className="text-3xl font-semibold tracking-tight tnum" value={-p.dropBps / 10_000} format={{ style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' }} />
          <span className="text-base text-muted-foreground tnum">SPYX ${nano(p.anchorNano).toFixed(2)}</span>
        </div>
        <Slider className="mt-5" min={0} max={30} step={1} value={[i]} onValueChange={v => setI(v[0])} aria-label="Fall at Monday's open" />
        <div className="mt-4 flex flex-wrap gap-2">
          {[5, 10, 20, 30, 50].map(d => (
            <button key={d} type="button" onClick={() => setI(d / 2)}
              className={cn('h-8 rounded-full border px-3.5 text-sm tnum transition-colors active:scale-[0.97]', i === d / 2 ? 'border-primary/50 bg-primary/10 text-foreground' : 'text-muted-foreground hover:text-foreground')}>
              −{d}%
            </button>
          ))}
        </div>
        <p className="mt-5 text-sm text-muted-foreground">
          {data.saleAtDropBps != null
            ? <>Kedge first sells at a fall of about <span className="text-foreground tnum">{data.saleAtDropBps / 100}%</span> (SPYX ${(start * (1 - data.saleAtDropBps / 10_000)).toFixed(2)}).</>
            : <>No sale up to a 60% fall.</>}
        </p>
      </div>
      <div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Loan to value</span>
          <HealthBadge health={p.healthBefore} />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <NumberFlow className="text-2xl font-semibold tnum" value={p.ltvBefore / 10_000} format={{ style: 'percent', maximumFractionDigits: 0 }} />
          {p.sells && <span className="text-sm text-muted-foreground tnum">→ {pct(p.ltvAfter)} after the sale</span>}
        </div>
        <div className="mt-5"><HealthRail ltvBps={p.ltvBefore} maxLtvBps={LIMIT} liqBps={liq} /></div>
        <div className="mt-6 min-h-[84px] rounded-lg border bg-subtle/50 px-4 py-3 text-sm leading-relaxed">
          {!p.sells ? (
            <>No sale. The loan holds at {pct(p.ltvBefore)} and every share stays pledged.</>
          ) : p.closed ? (
            <>Kedge sells all {sharesText(data.loan.sharesUnits)} and repays the loan. {micro(p.shortfallMicro) > 0.005 ? <>The sale falls <span className="text-bad tnum">{usd(micro(p.shortfallMicro))}</span> short of the debt.</> : <>You get back <span className="text-foreground tnum">{usd(micro(p.surplusMicro))}</span>.</>}</>
          ) : (
            <>Kedge sells <span className="text-foreground tnum">{sharesText(p.sellShares)}</span> and no more. The loan drops to {pct(p.ltvAfter)} and you keep <span className="text-foreground tnum">{sharesText(p.sharesAfter)}</span>.</>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Today's anchor price, same rules as a real loan. A sale is priced 0.75% under the anchor (estimated).</p>
      </div>
    </div>
  );
}

