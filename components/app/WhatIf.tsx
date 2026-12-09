'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, RotateCcw, SkipForward } from 'lucide-react';
import { Button } from '@/components/ds/button';
import { Slider } from '@/components/ds/slider';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ds/tabs';
import { Skeleton } from '@/components/ds/skeleton';
import { cn } from '@/lib/utils';
import { HealthRail, HealthBadge } from './HealthRail';
import { Notice, Panel, PageHead } from './ui';
import { usePaper } from './store';
import { micro, nano, pct, sharesText, usd } from '@/lib/app/fmt';
import type { ReplayResult, StressResult, Weekend } from '@/lib/app/types';

async function post<T>(url: string, body: unknown): Promise<T | { ok: false; message: string }> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return await r.json();
  } catch { return { ok: false, message: 'No connection. Try again.' }; }
}

const LIMIT = 3500;

/** Two ways to ask "what if": a fall on Monday's open (instant), or a real weekend played hour by hour. Neither writes anything. */
export function WhatIf({ loanId }: { loanId?: string }) {
  return (
    <Tabs defaultValue="replay" className="gap-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <div>
          <h2 className="text-base font-medium">What if?</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{loanId ? 'Test this loan.' : 'Test the biggest weekend loan your shares allow.'} Nothing here is saved.</p>
        </div>
        <TabsList>
          <TabsTrigger value="replay">Weekend</TabsTrigger>
          <TabsTrigger value="stress">Stress</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="replay" className="p-5"><Replay loanId={loanId} /></TabsContent>
      <TabsContent value="stress" className="p-5"><Stress loanId={loanId} /></TabsContent>
    </Tabs>
  );
}

export function WhatIfPanel({ loanId }: { loanId?: string }) {
  return <Panel><WhatIf loanId={loanId} /></Panel>;
}

/* ---------------------------------------------------------------- stress */

function Stress({ loanId }: { loanId?: string }) {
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

/* ---------------------------------------------------------------- replay */

const SCALES = [1, 5, 10, 15, 20] as const;
const utc = (ms: number) => new Date(ms).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
const dayOf = (id: string) => new Date(id + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const mv = (bp: number) => `${bp > 0 ? '+' : bp < 0 ? '−' : ''}${Math.abs(bp / 100).toFixed(1)}%`;

function Replay({ loanId }: { loanId?: string }) {
  const [weekends, setWeekends] = useState<Weekend[] | null>(null);
  const [wkId, setWkId] = useState<string | null>(null);
  const [mult, setMult] = useState<number>(15);
  const [mirror, setMirror] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [run, setRun] = useState<ReplayResult | null>(null);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  const biggest = (ws: Weekend[]) => [...ws].sort((a, b) => Math.abs(b.endBp) - Math.abs(a.endBp))[0];
  useEffect(() => {
    let live = true;
    fetch('/api/paper/replay').then(r => r.json()).then(j => {
      if (!live) return;
      if (j.ok) { setWeekends(j.weekends); setWkId(biggest(j.weekends)?.id ?? null); } else setErr(j.message);
    }).catch(() => live && setErr('No connection. Try again.'));
    return () => { live = false; };
  }, []);

  const go = useCallback(async () => {
    if (!wkId) return;
    setBusy(true); setErr(null); setRun(null); setPlaying(false);
    const r = await post<ReplayResult>('/api/paper/replay', { loanId, weekend: wkId, multiplier: mult, mirror });
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    setRun(r); setIdx(0);
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) setIdx(r.frames.length - 1); else setPlaying(true);
  }, [wkId, mult, mirror, loanId]);

  // Playback: about 12 s for a weekend; it holds on the sale so the moment can be read.
  const frames = run?.frames;
  useEffect(() => {
    if (!playing || !frames) return;
    if (idx >= frames.length - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setIdx(n => n + 1), frames[idx].sale ? 2200 : 170);
    return () => clearTimeout(t);
  }, [playing, idx, frames]);

  const wk = weekends?.find(w => w.id === wkId);

  return (
    <div>
      {!run && (
        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
          <div className="space-y-5">
            <div>
              <label htmlFor="wk" className="text-sm text-muted-foreground">Real weekend</label>
              {!weekends ? <Skeleton className="mt-1.5 h-10 w-full" /> : (
                <select id="wk" value={wkId ?? ''} onChange={e => setWkId(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border bg-card px-3 text-base tnum outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {weekends.map(w => <option key={w.id} value={w.id}>Fri {dayOf(w.id)} to Mon · {mv(w.endBp)} (low {mv(w.lowBp)})</option>)}
                </select>
              )}
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Size of the move</p>
              <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label="Size of the move">
                {SCALES.map(s => (
                  <button key={s} type="button" role="radio" aria-checked={mult === s} onClick={() => setMult(s)}
                    className={cn('h-9 min-w-12 rounded-lg border px-3 text-sm tnum transition-colors active:scale-[0.97]', mult === s ? 'border-primary/50 bg-primary/10 text-foreground' : 'text-muted-foreground hover:text-foreground')}>
                    {s === 1 ? 'As it was' : `×${s}`}
                  </button>
                ))}
              </div>
              <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-sm">
                <input type="checkbox" checked={mirror} onChange={e => setMirror(e.target.checked)} className="size-4 accent-[var(--primary)]" />
                Flip it into a fall
              </label>
            </div>
          </div>
          <div className="flex flex-col justify-between gap-5">
            <p className="text-sm leading-relaxed text-muted-foreground">
              The loan plays through the <span className="text-foreground">real hourly path</span> of a past weekend, Friday close to Monday open. At the sale line, Kedge asks True Markets for a <span className="text-foreground">live quote</span> and sells just enough.
              {mult > 1 || mirror ? <> The shape is real; it is <span className="text-foreground">scaled ×{mult}{mirror ? ' and flipped' : ''}</span>, and the run says so.</> : <> Unscaled, no recent weekend falls far enough to reach a sale.</>}
            </p>
            <div className="space-y-3">
              {wk && <p className="text-sm tnum text-muted-foreground">This run ends about {mv(Math.max(-9500, (mirror ? -wk.endBp : wk.endBp) * mult))} by Monday.</p>}
              <Button size="lg" className="h-11 w-full text-base active:scale-[0.98]" disabled={busy || !wkId} onClick={go}>
                <Play className="size-4" />{busy ? 'Getting a live quote…' : 'Run this weekend'}
              </Button>
              {weekends && weekends[0] && <button type="button" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => { setWkId(biggest(weekends).id); setMult(15); setMirror(true); }}>Use the worst case</button>}
            </div>
          </div>
        </div>
      )}
      {err && <div className="mt-4"><Notice tone="info">{err}</Notice></div>}
      {run && frames && <Player run={run} idx={idx} setIdx={setIdx} setPlaying={setPlaying} onAgain={() => { setRun(null); setPlaying(false); }} />}
    </div>
  );
}

function Player({ run, idx, setIdx, setPlaying, onAgain }: { run: ReplayResult; idx: number; setIdx: (n: number) => void; setPlaying: (b: boolean) => void; onAgain: () => void }) {
  const f = run.frames[idx];
  const last = idx >= run.frames.length - 1;
  const saleIdx = run.frames.findIndex(x => x.sale);
  const sale = saleIdx >= 0 && idx >= saleIdx ? run.frames[saleIdx].sale! : null;
  const liq = run.loan.liqThresholdBps;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground tnum">{utc(f.t)} · <span className="text-foreground">{run.multiplier > 1 || run.mirror ? `real weekend shape, scaled ×${run.multiplier}${run.mirror ? ', flipped' : ''}` : 'real weekend, as it happened'}</span></div>
        <div className="flex gap-2">
          {!last && <Button variant="ghost" size="sm" onClick={() => { setPlaying(false); setIdx(run.frames.length - 1); }}><SkipForward className="size-4" />Skip to Monday</Button>}
          <Button variant="secondary" size="sm" onClick={onAgain}><RotateCcw className="size-4" />New run</Button>
        </div>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1.25fr_1fr] lg:gap-10">
        <div>
          <div className="flex items-baseline gap-3">
            <NumberFlow className="text-3xl font-semibold tracking-tight tnum" value={f.moveBp / 10_000} format={{ style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' }} />
            <span className="text-base text-muted-foreground tnum">SPYX ${nano(f.anchorNano).toFixed(2)}</span>
          </div>
          <PathChart run={run} idx={idx} />
        </div>
        <div>
          <div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">Loan to value</span><HealthBadge health={f.health} /></div>
          <NumberFlow className="mt-2 block text-2xl font-semibold tnum" value={f.ltvBps / 10_000} format={{ style: 'percent', maximumFractionDigits: 0 }} />
          <div className="mt-5"><HealthRail ltvBps={f.ltvBps} maxLtvBps={LIMIT} liqBps={liq} /></div>
          <dl className="mt-6 grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-xs text-muted-foreground">You owe</dt><dd className="mt-1 font-medium tnum">{usd(micro(f.debtMicro))}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Shares pledged</dt><dd className="mt-1 font-medium tnum">{sharesText(f.sharesUnits)}</dd></div>
          </dl>
        </div>
      </div>

      <AnimatePresence>
        {sale && (
          <motion.div key="sale" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
            className="mt-6 rounded-xl border border-bad/30 bg-bad-soft p-4 sm:p-5">
            <p className="text-sm font-medium text-bad">Sale line reached · {utc(run.frames[saleIdx].t)}</p>
            <p className="mt-1.5 text-base">
              Kedge sells <span className="font-medium tnum">{sharesText(sale.sellShares)}</span> {sale.closed ? '(the whole position)' : 'and no more'} at <span className="font-medium tnum">${nano(sale.priceNano).toFixed(2)}</span> and
              pays <span className="font-medium tnum">{usd(micro(sale.paidToDebtMicro))}</span> to the loan
              {sale.closed
                ? <>{micro(sale.surplusMicro) > 0.005 ? <>, returning <span className="font-medium tnum">{usd(micro(sale.surplusMicro))}</span> to you.</> : <>. The sale falls <span className="tnum">{usd(micro(sale.shortfallMicro))}</span> short of the debt.</>}</>
                : <>. The loan is back to <span className="font-medium tnum">{pct(run.frames[saleIdx].ltvBps)}</span> and <span className="font-medium tnum">{sharesText(run.frames[saleIdx].sharesUnits)}</span> stays yours.</>}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Historic price path, today's real quote.{' '}
              {sale.source === 'gateway-quote' && sale.raw?.price
                ? <>True Markets quoted {Number(sale.raw.qty).toFixed(4)} SPYX at ${Number(sale.raw.price).toFixed(2)} (fee ${Number(sale.raw.fee ?? 0).toFixed(2)}) at {new Date(run.quote?.quotedAt ?? Date.now()).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}. {Number(run.quote?.discountBp ?? 0) > 0 ? <>Its {Number(run.quote?.discountBp ?? 0) / 100}% gap under today's anchor is applied to the old price here.</> : <>That is at or above today's anchor, so no discount is applied.</>} Kedge only sells within 1.5% of the anchor.</>
                : <>The live quote was unavailable, so the price is the anchor less 0.75% (estimated).</>}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
      {last && !sale && <div className="mt-6"><Notice tone="info">No sale. The loan finished the weekend at {pct(f.ltvBps)}; the sale line is {pct(liq)}. Try a bigger move.</Notice></div>}
    </div>
  );
}

/** The weekend's price path drawn up to the current hour, with the level at which this loan would sell. */
function PathChart({ run, idx }: { run: ReplayResult; idx: number }) {
  const W = 640, H = 190, PAD = 10;
  const pts = useMemo(() => run.frames.map(f => nano(f.anchorNano)), [run]);
  const f0 = run.frames[0];
  const saleLevel = (nano(f0.anchorNano) * f0.ltvBps) / run.loan.liqThresholdBps;
  const lo = Math.min(...pts, saleLevel) * 0.985, hi = Math.max(...pts, saleLevel) * 1.01;
  const x = (i: number) => PAD + (i / Math.max(1, pts.length - 1)) * (W - 2 * PAD);
  const y = (v: number) => PAD + (1 - (v - lo) / (hi - lo)) * (H - 2 * PAD);
  const d = (n: number) => pts.slice(0, n + 1).map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const saleIdx = run.frames.findIndex(f => f.sale);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 h-auto w-full overflow-visible" role="img" aria-label="SPYX price across the weekend with the sale level">
      <line x1={PAD} x2={W - PAD} y1={y(saleLevel)} y2={y(saleLevel)} stroke="var(--bad)" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" opacity="0.75" />
      <text x={W - PAD} y={y(saleLevel) - 6} textAnchor="end" fontSize="11" fill="var(--bad)">sale price ${saleLevel.toFixed(0)}</text>
      <path d={d(pts.length - 1)} fill="none" stroke="var(--border)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <path d={d(idx)} fill="none" stroke="var(--foreground)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(idx)} cy={y(pts[idx])} r="4" fill="var(--foreground)" />
      {saleIdx >= 0 && idx >= saleIdx && <circle cx={x(saleIdx)} cy={y(pts[saleIdx])} r="7" fill="none" stroke="var(--bad)" strokeWidth="2" />}
    </svg>
  );
}

/** The /weekend page: pick what to test (the biggest loan the shares allow, or one open loan), then the same panel. */
export function WeekendPage() {
  const { data } = usePaper();
  const open = (data?.loans ?? []).filter(l => l.status === 'open');
  const [pick, setPick] = useState<string>('max');
  if (!data) return <div aria-busy><Skeleton className="mb-6 h-8 w-48" /><Skeleton className="h-[420px] rounded-xl" /></div>;
  const chosen = open.find(l => l.id === pick)?.id;
  return (
    <div>
      <PageHead title="Weekend" sub="Live a real weekend before you borrow. Markets shut Friday night; prices keep moving." />
      {open.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="What to test">
          {[{ id: 'max', label: 'Biggest weekend loan' }, ...open.map(l => ({ id: l.id, label: `Your ${usd(micro(l.principalMicro), 0)} loan` }))].map(o => (
            <button key={o.id} type="button" role="radio" aria-checked={pick === o.id} onClick={() => setPick(o.id)}
              className={cn('h-9 rounded-full border px-4 text-sm transition-colors active:scale-[0.97]', pick === o.id ? 'border-primary/50 bg-primary/10 text-foreground' : 'text-muted-foreground hover:text-foreground')}>{o.label}</button>
          ))}
        </div>
      )}
      <WhatIfPanel key={chosen ?? 'max'} loanId={chosen} />
    </div>
  );
}
