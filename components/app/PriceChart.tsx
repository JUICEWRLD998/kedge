'use client';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import NumberFlow from '@number-flow/react';
import { cn } from '@/lib/utils';
import { signedPct } from '@/lib/app/fmt';

type Pt = { t: number; p: number };
const W = 640, H = 180;

/** SPYX in dollars: the S&P perp scaled by the ratio at the last close. A picture of the price, never an input to lending. */
export function PriceChart({ live }: { live: number | null }) {
  const [range, setRange] = useState<'1d' | '1w'>('1d');
  const [pts, setPts] = useState<Pt[] | null>(null);
  const [err, setErr] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let off = false;
    setErr(false);
    fetch(`/api/chart?range=${range}`).then(r => r.json()).then(j => { if (!off) { if (j.ok) setPts(j.points); else setErr(true); } }).catch(() => !off && setErr(true));
    return () => { off = true; };
  }, [range]);

  const geo = useMemo(() => {
    if (!pts || pts.length < 2) return null;
    let lo = Infinity, hi = -Infinity;
    for (const q of pts) { lo = Math.min(lo, q.p); hi = Math.max(hi, q.p); }
    const pad = (hi - lo || hi * 0.001) * 0.18; lo -= pad; hi += pad;
    const x = (i: number) => (i / (pts.length - 1)) * W;
    const y = (p: number) => H - ((p - lo) / (hi - lo)) * H;
    const line = pts.map((q, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(q.p).toFixed(1)}`).join('');
    return { line, area: `${line}L${W},${H}L0,${H}Z`, x, y };
  }, [pts]);

  const first = pts?.[0]?.p ?? null;
  const shown = hover !== null && pts ? pts[hover].p : live ?? pts?.at(-1)?.p ?? null;
  const change = first && shown ? ((shown - first) / first) * 100 : 0;
  const up = change >= 0;

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!pts || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setHover(Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (pts.length - 1)));
  };

  return (
    <div>
      <div className="flex items-start justify-between gap-4 px-5 pt-4">
        <div>
          <p className="text-sm text-muted-foreground">SPYX · S&amp;P 500 tracker</p>
          <div className="mt-1 flex items-baseline gap-2.5">
            {shown !== null ? <NumberFlow className="text-2xl font-semibold tracking-tight tnum" value={shown} format={{ style: 'currency', currency: 'USD' }} /> : <span className="h-8 w-32 animate-pulse rounded bg-subtle" />}
            {first !== null && <span className={cn('text-sm font-medium tnum', up ? 'text-good' : 'text-bad')}>{signedPct(change, 2)}</span>}
          </div>
          <p className="mt-0.5 h-4 text-xs text-muted-foreground tnum">{hover !== null && pts ? new Date(pts[hover].t).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : range === '1d' ? 'Past 24 hours' : 'Past week'}</p>
        </div>
        <div role="tablist" aria-label="Range" className="flex rounded-md border bg-background p-0.5">
          {(['1d', '1w'] as const).map(r => (
            <button key={r} role="tab" aria-selected={range === r} onClick={() => setRange(r)}
              className={cn('h-7 rounded-[5px] px-2.5 text-xs font-medium uppercase text-muted-foreground transition-colors', range === r && 'bg-subtle text-foreground')}>{r}</button>
          ))}
        </div>
      </div>
      <div ref={ref} className="relative mt-3 h-[180px] touch-none select-none" onPointerMove={move} onPointerLeave={() => setHover(null)}>
        {geo ? (
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="size-full" aria-label={`SPYX price, ${range}`} role="img">
            <defs>
              <linearGradient id="pc-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={up ? 'var(--good)' : 'var(--bad)'} stopOpacity="0.16" />
                <stop offset="1" stopColor={up ? 'var(--good)' : 'var(--bad)'} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={geo.area} fill="url(#pc-fill)" />
            <path d={geo.line} fill="none" stroke={up ? 'var(--good)' : 'var(--bad)'} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            {hover !== null && pts && <line x1={geo.x(hover)} x2={geo.x(hover)} y1="0" y2={H} stroke="var(--foreground)" strokeOpacity="0.25" vectorEffect="non-scaling-stroke" />}
          </svg>
        ) : (
          <div className="grid size-full place-items-center text-sm text-muted-foreground">{err ? 'Price history is unavailable right now.' : <span className="h-full w-full animate-pulse bg-subtle/40" />}</div>
        )}
      </div>
    </div>
  );
}
