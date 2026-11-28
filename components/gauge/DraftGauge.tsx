'use client';
import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { formatUsdFloor } from '@/lib/credit/money';
import { spring, ease } from '@/lib/motion';
import s from './DraftGauge.module.css';

/** The column's top is 80% of the shares' value: the sale line (70%) sits under it with a mark of headroom. */
export const TOP_BPS = 8000;
const MAX_DRAG_BPS = 6900;
const MARKS = [10, 20, 30, 40, 50, 60, 70];

export type GaugeTone = 'water' | 'watch' | 'sale';

type Props = {
  valueMicro: bigint;
  /** The waterline: the loan as a share of the value, in bps. */
  levelBps: number;
  marketState: 'open' | 'closed';
  tone: GaugeTone;
  /** The lien is on: the clamps are shut and the line runs to the cash. */
  held: boolean;
  interactive: boolean;
  onLevel?: (bps: number, how: 'drag' | 'key') => void;
  /** Changes to this number shake the column once (a refusal). */
  shakeKey?: number;
  valueText: string;
  sharesText: string;
  /** Accessible value text of the slider. */
  levelLabel: string;
};

const pct = (bps: number) => `${(1 - bps / TOP_BPS) * 100}%`;
const usd = (valueMicro: bigint, bps: number) => valueMicro === 0n ? '—' : formatUsdFloor((valueMicro * BigInt(bps)) / 10_000n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export function DraftGauge(p: Props) {
  const reduce = useReducedMotion();
  const columnRef = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const first = useRef(true);
  const level = useMotionValue(0); // fraction of the column, 0..1
  // Full transform strings, not the y shorthand: they stay on the compositor while the page is busy.
  const y = useTransform(level, f => `translateY(${(1 - f) * 100}%)`);
  // The fill is counter-moved so its gradient stays fixed to the hull: deeper water is darker wherever the surface is.
  const yInv = useTransform(level, f => `translateY(${-(1 - f) * 100}%)`);

  // Water finds its level. Under a finger it follows with no lag; everywhere else it settles.
  useEffect(() => {
    const target = Math.max(0, Math.min(1, p.levelBps / TOP_BPS));
    if (dragging.current || reduce) { level.set(target); first.current = false; return; }
    const c = animate(level, target, first.current ? { ...spring.settle, delay: 0.15 } : spring.settle);
    first.current = false;
    return () => c.stop();
  }, [p.levelBps, level, reduce]);

  // A refusal: the hull shakes once, so the refusal has a shape and not only a colour.
  useEffect(() => {
    if (!p.shakeKey || !body.current || reduce) return;
    const c = animate(body.current, { transform: ['translateX(0px)', 'translateX(-6px)', 'translateX(5px)', 'translateX(-3px)', 'translateX(0px)'] }, { duration: 0.28, ease: ease.out });
    return () => c.stop();
  }, [p.shakeKey, reduce]);

  const fromPointer = (clientY: number) => {
    const r = columnRef.current!.getBoundingClientRect();
    const f = (r.bottom - clientY) / r.height;
    return Math.round(Math.max(0, Math.min(MAX_DRAG_BPS / TOP_BPS, f)) * TOP_BPS);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!p.interactive || !p.onLevel) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (dragging.current) return; // a second finger does not move the line
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    p.onLevel(fromPointer(e.clientY), 'drag');
  };
  const move = (e: PointerEvent<HTMLDivElement>) => { if (dragging.current) p.onLevel?.(fromPointer(e.clientY), 'drag'); };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const key = (e: KeyboardEvent) => {
    if (!p.interactive || !p.onLevel) return;
    const step = e.shiftKey ? 10 : 100;
    const k: Record<string, number> = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 500, PageDown: -500 };
    let next: number | null = null;
    if (e.key in k) next = p.levelBps + k[e.key];
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = p.marketState === 'closed' ? 3500 : 5000;
    if (next === null) return;
    e.preventDefault();
    p.onLevel(Math.max(0, Math.min(MAX_DRAG_BPS, next)), 'key');
  };

  const limits = [
    { bps: 3500, name: 'Weekend limit', note: 'when NYSE is closed', active: p.marketState === 'closed', kind: 'limit' as const },
    { bps: 5000, name: 'Weekday limit', note: 'when NYSE is open', active: p.marketState === 'open', kind: 'limit' as const },
    { bps: 7000, name: 'Sale line', note: 'Kedge sells to repay', active: true, kind: 'sale' as const },
  ];

  return (
    <div className={s.gauge} data-tone={p.tone} data-held={p.held || undefined}>
      <div className={s.head}>
        <span className={s.headLabel}>Your shares</span>
        <span className={`${s.headValue} num`}>{p.valueText}</span>
        <span className={`${s.headShares} num`}>{p.sharesText}</span>
        <AnimatePresence initial={false}>
          {p.held ? (
            <motion.span key="held" className={s.heldChip} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.5, duration: 0.24, ease: ease.out } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
              Held in your wallet
            </motion.span>
          ) : null}
        </AnimatePresence>
      </div>

      <motion.div ref={body} className={s.body} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-interactive={p.interactive || undefined}>
        <div className={s.hull}>
        <div className={s.column} ref={columnRef}>
          <motion.div className={s.water} style={{ transform: y }} aria-hidden="true">
            <motion.div className={s.waterFill} style={{ transform: yInv }}>
              {p.tone === 'watch' ? <div className={s.waterWatch} /> : null}
            </motion.div>
          </motion.div>
          {MARKS.map(m => (
            <div key={m} className={s.mark} style={{ top: pct(m * 100) }} aria-hidden="true">
              <span className={`${s.markNum} num`}>{m}</span>
            </div>
          ))}
          {limits.map(l => (
            <div key={l.bps} className={s.limitLine} data-kind={l.kind} data-active={l.active || undefined} style={{ top: pct(l.bps) }} aria-hidden="true" />
          ))}
        </div>
        {/* The clamps exist only while the lien is on: they draw in from the centre, then land with a thud. */}
        <AnimatePresence initial={false}>
          {p.held
            ? (['top', 'bottom'] as const).map(side => (
                <motion.div
                  key={side}
                  className={s.clamp}
                  data-side={side}
                  initial={{ clipPath: 'inset(0% 50% 0% 50%)', transform: 'scale(1)', opacity: 0 }}
                  animate={{ clipPath: 'inset(0% 0% 0% 0%)', transform: ['scale(1.04)', 'scale(1)'], opacity: 1 }}
                  exit={{ clipPath: 'inset(0% 50% 0% 50%)', opacity: 0, transition: reduce ? { duration: 0 } : { duration: 0.16, ease: ease.out } }}
                  transition={reduce ? { duration: 0 } : { clipPath: { duration: 0.32, ease: ease.inOut, delay: 0.12 }, opacity: { duration: 0.12, delay: 0.12 }, transform: { ...spring.thud, delay: 0.44 } }}
                  aria-hidden="true"
                />
              ))
            : null}
        </AnimatePresence>
        </div>

        <ul className={s.rail} aria-label="Limits on your shares">
          {limits.map(l => (
            <li key={l.bps} className={s.railItem} data-kind={l.kind} data-active={l.active || undefined} style={{ top: pct(l.bps) }}>
              <span className={s.railName}>{l.name} <span className="num">{l.bps / 100}%</span></span>
              <span className={`${s.railUsd} num`}>{usd(p.valueMicro, l.bps)}</span>
              {!l.active || l.kind === 'sale' ? <span className={s.railNote}>{l.note}</span> : null}
            </li>
          ))}
        </ul>

        {p.interactive || p.levelBps > 0 ? <div className={s.lineTrack}>
          <motion.div className={s.lineRow} style={{ transform: y }}>
            <div
              className={s.tab}
              role={p.interactive ? 'slider' : undefined}
              tabIndex={p.interactive ? 0 : -1}
              aria-label={p.interactive ? 'Amount to borrow' : undefined}
              aria-valuemin={p.interactive ? 0 : undefined}
              aria-valuemax={p.interactive ? MAX_DRAG_BPS / 100 : undefined}
              aria-valuenow={p.interactive ? Math.round(p.levelBps) / 100 : undefined}
              aria-valuetext={p.interactive ? p.levelLabel : undefined}
              aria-orientation={p.interactive ? 'vertical' : undefined}
              aria-hidden={p.interactive ? undefined : true}
              onKeyDown={key}
            >
              <span className={`${s.tabPct} num`}>{(p.levelBps / 100).toFixed(p.levelBps < 1000 ? 2 : 1)}%</span>
              {p.interactive ? <span className={s.grip} aria-hidden="true"><i /><i /><i /></span> : null}
            </div>
            <div className={s.line} aria-hidden="true" />
            <motion.div
              className={s.reach}
              aria-hidden="true"
              initial={false}
              animate={{ transform: p.held ? 'scaleX(1)' : 'scaleX(0)', opacity: p.held ? 1 : 0 }}
              transition={reduce ? { duration: 0 } : { duration: 0.4, ease: ease.inOut, delay: p.held ? 0.12 : 0 }}
            />
          </motion.div>
        </div> : null}

        
      </motion.div>
    </div>
  );
}
