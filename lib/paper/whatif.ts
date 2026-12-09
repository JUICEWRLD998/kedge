import { HL_URL, SOURCES } from '@/lib/price/sources';
import { PARAMS } from '@/lib/credit/params';
import { loadAccount, defaultDeps, type Deps } from './service';
import { open, owed, view, DECIMALS, type Account, type Loan, type PriceCtx, type SaleQuote } from './engine';
import { replay, weekendPath, scalePath, pathMoves, type Candle, type PathPoint } from './replay';

const H = 3_600_000;
const j = (x: unknown) => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));

export type Weekend = { id: string; startMs: number; endMs: number; endBp: number; lowBp: number };

import snapshot from '@/evidence/weekends-hl-1h.json';

let cache: { at: number; candles: Candle[] } | null = null;
const frozen: Candle[] = (snapshot.candles as number[][]).map(([t, o, c]) => ({ t, o, c }));

/**
 * Hourly candles for the S&P 500 perp (Hyperliquid xyz:SP500). Finished weekends never change, so history comes from the committed
 * snapshot (evidence/weekends-hl-1h.json). Hyperliquid is asked only for hours after the snapshot, and if that fails the snapshot alone serves.
 */
export async function loadCandles(f: typeof fetch = fetch, nowMs = Date.now()): Promise<Candle[]> {
  if (cache && nowMs - cache.at < H) return cache.candles;
  let fresh: Candle[] = [];
  try {
    const from = frozen[frozen.length - 1].t;
    const res = await f(HL_URL, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ type: 'candleSnapshot', req: { coin: SOURCES.perp.hlCoin, interval: '1h', startTime: from, endTime: nowMs } }),
    });
    if (res.ok) fresh = ((await res.json()) as { t: number; o: string; c: string }[]).map(c => ({ t: c.t, o: Number(c.o), c: Number(c.c) })).filter(c => c.o > 0 && c.c > 0 && c.t > from);
  } catch { /* the snapshot is enough for every finished weekend */ }
  const candles = [...frozen, ...fresh];
  cache = { at: nowMs, candles };
  return candles;
}

/** Friday 21:00 UTC to Monday 14:00 UTC, the window in which NYSE and the tokenised pools are both shut. Newest first. */
export function weekendsFrom(candles: Candle[], nowMs: number): Weekend[] {
  const out: Weekend[] = [];
  const first = candles[0]?.t ?? 0;
  for (let d = new Date(nowMs); out.length < 40 && d.getTime() > first; d = new Date(d.getTime() - 86_400_000)) {
    if (d.getUTCDay() !== 5) continue;
    const startMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 21);
    const endMs = startMs + 65 * H;
    if (startMs < first || endMs > nowMs) continue;
    const p = weekendPath(candles, startMs, endMs);
    if (p.length < 40) continue;
    out.push({ id: new Date(startMs).toISOString().slice(0, 10), startMs, endMs, ...pathMoves(p) });
  }
  return out;
}

type Pick = { account: Account; loan: Loan; hypothetical: boolean } | { error: string };

/** The loan a what-if runs on: one of the user's open loans, or a hypothetical maximum weekend loan on their free shares. */
async function pickLoan(accountId: string, loanId: string | undefined, price: PriceCtx, now: Date, newId: () => string): Promise<Pick> {
  const s = await loadAccount(accountId);
  if (!s) return { error: 'Unknown paper account.' };
  if (loanId) {
    const l = s.loans.find(x => x.id === loanId);
    if (!l || l.status !== 'open') return { error: 'That loan is not open.' };
    const o = owed(l, now);
    return { account: s.account, loan: { ...l, accruedMicro: o.interestMicro, accrualAt: now }, hypothetical: false };
  }
  if (s.account.sharesUnits <= 0n) return { error: 'Every share is pledged. Pick one of your open loans to test.' };
  if (!price.anchor.ok) return { error: 'Pricing is paused right now.' };
  const value = (s.account.sharesUnits * price.anchor.priceNano) / 10n ** BigInt(DECIMALS + 3);
  const principal = (value * BigInt(PARAMS.maxLtvClosedBps)) / 10_000n - 1n;
  const r = open({ account: s.account, openLoans: 0, principalMicro: principal, sharesUnits: s.account.sharesUnits, price, now, id: newId() });
  if (!r.ok) return { error: r.message };
  return { account: r.account, loan: r.loan, hypothetical: true };
}

/**
 * Run a copy of a loan through a real past weekend (scaled and/or mirrored on request). A sale is priced from a live Gateway quote for
 * those shares: its discount to today's anchor is applied to the historic anchor, so the price path is old and the execution quote is real.
 * Nothing is written.
 */
export async function runReplay(a: { accountId: string; loanId?: string; weekend: string; multiplier: number; mirror: boolean }, deps: Deps = defaultDeps, candles?: Candle[]) {
  const now = deps.now();
  const av = await deps.sharedAnchor();
  if (!av.anchor.ok) return { ok: false as const, message: "Pricing is paused right now, so a replay cannot start from today's price." };
  const price: PriceCtx = { anchor: av.anchor, state: 'closed' };
  const picked = await pickLoan(a.accountId, a.loanId, price, now, deps.newId);
  if ('error' in picked) return { ok: false as const, message: picked.error };
  const cs = candles ?? (await loadCandles());
  const wk = weekendsFrom(cs, now.getTime()).find(w => w.id === a.weekend);
  if (!wk) return { ok: false as const, message: 'That weekend is not available.' };
  const mult = Math.min(Math.max(a.multiplier, 1), 40);
  const path = scalePath(weekendPath(cs, wk.startMs, wk.endMs), mult, a.mirror);
  const startAnchor = av.anchor.priceNano;

  let live: { source: string; discountBp: bigint; livePriceNano: bigint; raw: unknown } | null = null;
  const quote = async (shares: bigint, histAnchor: bigint): Promise<SaleQuote> => {
    const q = await deps.quoteSell(shares, startAnchor);
    const gross = (shares * q.priceNano) / 10n ** BigInt(DECIMALS + 3);
    const disc = q.priceNano >= startAnchor ? 0n : ((startAnchor - q.priceNano) * 10_000n) / startAnchor;
    const feeRatioE9 = gross > 0n ? (q.feeMicro * 1_000_000_000n) / gross : 0n;
    live = { source: q.source, discountBp: disc, livePriceNano: q.priceNano, raw: q.raw ?? null };
    const px = (histAnchor * (10_000n - disc)) / 10_000n;
    const g2 = (shares * px) / 10n ** BigInt(DECIMALS + 3);
    return { priceNano: px, feeMicro: (g2 * feeRatioE9) / 1_000_000_000n, source: q.source, quotedAt: q.quotedAt, raw: q.raw };
  };
  const out = await replay({ account: picked.account, loan: picked.loan, path, startAnchorNano: startAnchor, quote });
  return {
    ok: true as const,
    ...j({
      weekend: wk, multiplier: mult, mirror: a.mirror, hypothetical: picked.hypothetical, startAnchorNano: startAnchor,
      loan: { principalMicro: picked.loan.principalMicro, sharesUnits: picked.loan.sharesUnits, liqThresholdBps: picked.loan.liqThresholdBps, targetLtvBps: picked.loan.targetLtvBps },
      frames: out.frames, sold: out.sold,
      quote: live ? { ...(live as object), quotedAt: now.toISOString() } : null,
      end: { sharesUnits: out.loan.sharesUnits, status: out.loan.status, cashGainMicro: out.account.cashMicro - picked.account.cashMicro },
    }),
  };
}

/** 0 to 60% falls in 2% steps (bp). */
export const STRESS_STEPS = Array.from({ length: 31 }, (_, i) => i * 200);

/**
 * "Monday opens down X%": the loan's health and any sale at each step, from the same engine and today's real anchor.
 * The sale is priced at the anchor less the measured sell spread and labelled estimated; no quote is fetched, nothing is written.
 */
export async function runStress(a: { accountId: string; loanId?: string }, deps: Deps = defaultDeps) {
  const now = deps.now();
  const av = await deps.sharedAnchor();
  if (!av.anchor.ok) return { ok: false as const, message: 'Pricing is paused right now.' };
  const price: PriceCtx = { anchor: av.anchor, state: av.marketState };
  const picked = await pickLoan(a.accountId, a.loanId, price, now, deps.newId);
  if ('error' in picked) return { ok: false as const, message: picked.error };
  const start = av.anchor.priceNano;
  const est = async (shares: bigint, hist: bigint): Promise<SaleQuote> => {
    const px = (hist * 9_925n) / 10_000n;
    const gross = (shares * px) / 10n ** BigInt(DECIMALS + 3);
    return { priceNano: px, feeMicro: (gross * BigInt(PARAMS.feeBps)) / 10_000n, source: 'estimated', quotedAt: now };
  };
  const t = now.getTime();
  const v0 = view(picked.loan, start, av.marketState, now);
  const points = [];
  for (const drop of STRESS_STEPS) {
    const path: PathPoint[] = [{ t, ratio: 1 - drop / 10_000 }];
    const out = await replay({ account: picked.account, loan: picked.loan, path, startAnchorNano: start, quote: est });
    const f = out.frames[0];
    const before = view(picked.loan, (start * BigInt(10_000 - drop)) / 10_000n, av.marketState, now);
    points.push({
      dropBps: drop, anchorNano: f.anchorNano, ltvBefore: before.ltvBps, healthBefore: before.health,
      sells: !!f.sale, sellShares: f.sale?.sellShares ?? 0n, closed: f.sale?.closed ?? false,
      ltvAfter: f.ltvBps, sharesAfter: f.sharesUnits, surplusMicro: f.sale?.surplusMicro ?? 0n, shortfallMicro: f.sale?.shortfallMicro ?? 0n,
    });
  }
  return {
    ok: true as const,
    ...j({
      hypothetical: picked.hypothetical, startAnchorNano: start,
      loan: { principalMicro: picked.loan.principalMicro, sharesUnits: picked.loan.sharesUnits, debtMicro: v0.debtMicro, ltvBps: v0.ltvBps, liqThresholdBps: picked.loan.liqThresholdBps, saleLineNano: v0.saleLineNano },
      /** Smallest fall (bp, on the 2% grid) at which a sale fires; null if none up to 60%. */
      saleAtDropBps: points.find(p => p.sells)?.dropBps ?? null,
      points,
    }),
  };
}
