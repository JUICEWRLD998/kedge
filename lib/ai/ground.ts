/**
 * Grounding: every figure the assistant states must come from a tool result (or from the user's own words).
 * "Figure" means a number with a $ or %, a decimal, or a value of 100 or more. Bare small counts ("2 loans") pass.
 * A figure is grounded when it equals a source number, or is a source number honestly rounded to the answer's own precision
 * ($1,749.99 may be said as $1,750; $1,750 may not be said as $1,800).
 */
const NUM = /(\$|−|-)?\s?(\d[\d,]*(?:\.\d+)?)(\s?(?:%|bp|bps))?/g;

export type Figure = { raw: string; value: number; decimals: number; money: boolean; percent: boolean };

export function figures(text: string): Figure[] {
  const out: Figure[] = [];
  for (const m of text.matchAll(NUM)) {
    const digits = m[2].replace(/,/g, '');
    const value = Number(digits);
    if (!Number.isFinite(value)) continue;
    const decimals = digits.includes('.') ? digits.split('.')[1].length : 0;
    out.push({ raw: m[0].trim(), value, decimals, money: m[1] === '$', percent: !!m[3] });
  }
  return out;
}

/** The figures a sentence must be able to point at. */
const needsSource = (f: Figure) => f.money || f.percent || f.decimals > 0 || f.value >= 100;

export function sourceNumbers(...texts: string[]): number[] {
  const set = new Set<number>();
  for (const t of texts) for (const f of figures(t)) set.add(f.value);
  return [...set];
}

const round = (v: number, dp: number) => Math.round(v * 10 ** dp) / 10 ** dp;
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** Figures in `answer` that no source supports. Empty means grounded. */
export function ungrounded(answer: string, sources: number[]): string[] {
  const bad: string[] = [];
  for (const f of figures(answer)) {
    if (!needsSource(f)) continue;
    const ok = sources.some(s => same(s, f.value) || same(round(s, f.decimals), f.value) || (f.percent && same(round(s * 100, f.decimals), f.value)) || (f.percent && same(round(s / 100, f.decimals), f.value)));
    if (!ok) bad.push(f.raw);
  }
  return bad;
}
