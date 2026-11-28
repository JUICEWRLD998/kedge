'use client';
import { useMemo, useRef, useState, type PointerEvent } from 'react';
import s from './PriceChart.module.css';

export type ChartPoint = { t: number; p: number };
const W = 600;
const H = 200;
const PAD = 0.14; // headroom above and below the line, as a share of the range

/** A line chart with a crosshair. The hovered point goes to the parent, which shows it in the price header. */
export function PriceChart({ points, tone, label, onScrub, empty }: {
  points: ChartPoint[]; tone: 'up' | 'down'; label: string; onScrub?: (p: ChartPoint | null) => void; empty: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState<number | null>(null);

  const geo = useMemo(() => {
    if (points.length < 2) return null;
    let lo = Infinity, hi = -Infinity;
    for (const q of points) { if (q.p < lo) lo = q.p; if (q.p > hi) hi = q.p; }
    const span = hi - lo || hi * 0.001 || 1;
    lo -= span * PAD; hi += span * PAD;
    const x = (k: number) => (k / (points.length - 1)) * W;
    const y = (p: number) => H - ((p - lo) / (hi - lo)) * H;
    const line = points.map((q, k) => `${k ? 'L' : 'M'}${x(k).toFixed(2)},${y(q.p).toFixed(2)}`).join('');
    return { line, area: `${line}L${W},${H}L0,${H}Z`, y };
  }, [points]);

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!geo || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const k = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (points.length - 1));
    setI(k);
    onScrub?.(points[k]);
  };
  const leave = () => { setI(null); onScrub?.(null); };

  if (!geo) return <div className={s.empty}>{empty}</div>;
  const left = i === null ? 0 : (i / (points.length - 1)) * 100;
  return (
    <div ref={ref} className={s.chart} data-tone={tone} onPointerMove={move} onPointerLeave={leave} role="img" aria-label={label}>
      <svg className={s.svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {[0.25, 0.5, 0.75].map(f => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} className={s.grid} />)}
        <path d={geo.area} className={s.area} />
        <path d={geo.line} className={s.line} />
      </svg>
      {i !== null ? (
        <>
          <span className={s.cursor} style={{ left: `${left}%` }} />
          <span className={s.dot} style={{ left: `${left}%`, top: `${(geo.y(points[i].p) / H) * 100}%` }} />
        </>
      ) : null}
    </div>
  );
}
