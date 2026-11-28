import s from './HealthBar.module.css';

const SCALE = 8000; // the bar runs from 0 to 80% loan-to-value, so the 70% sale line sits inside it

export type HealthTone = 'positive' | 'warning' | 'negative';
export function healthOf(ltvBps: number, limitBps: number, saleBps: number): { tone: HealthTone; word: string } {
  if (ltvBps >= saleBps) return { tone: 'negative', word: 'At the sale line' };
  if (ltvBps > limitBps) return { tone: 'warning', word: 'Above the borrow limit' };
  return { tone: 'positive', word: 'Healthy' };
}

/** Loan-to-value against the borrow limit and the sale line: a bar, two marks and a word. Never colour alone. */
export function HealthBar({ ltvBps, limitBps, saleBps, label = 'Loan-to-value' }: { ltvBps: number; limitBps: number; saleBps: number; label?: string }) {
  const h = healthOf(ltvBps, limitBps, saleBps);
  const at = (b: number) => `${Math.min(100, (b / SCALE) * 100)}%`;
  const pct = (ltvBps / 100).toFixed(1);
  return (
    <div className={s.wrap} data-tone={h.tone}>
      <div className={s.top}>
        <span className={s.label}>{label} <b className={`${s.value} num`}>{pct}%</b></span>
        <span className={s.word}>{h.word}</span>
      </div>
      <div className={s.track} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={SCALE / 100} aria-valuenow={ltvBps / 100} aria-valuetext={`${pct}%, ${h.word}`}>
        <span className={s.fill} style={{ transform: `scaleX(${Math.min(1, Math.max(0, ltvBps) / SCALE)})` }} />
        <span className={s.mark} style={{ left: at(limitBps) }} />
        <span className={`${s.mark} ${s.markSale}`} style={{ left: at(saleBps) }} />
      </div>
      <div className={s.legend}>
        <span className={s.legendItem}><span className={s.swatch} aria-hidden="true" />Borrow limit {limitBps / 100}%</span>
        <span className={s.legendItem}><span className={`${s.swatch} ${s.swatchSale}`} aria-hidden="true" />Sale line {saleBps / 100}%</span>
      </div>
    </div>
  );
}
