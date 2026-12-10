import { and, eq, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { db, schema } from '@/lib/db';
import { PARAMS } from '@/lib/credit/params';
import { buyGuardOk, DEFAULT_SYMBOL, getCatalogAsset } from '@/lib/credit/catalog';
import { parseUnits, formatUnits } from '@/lib/credit/money';
import { refusals, type Refusal } from '@/lib/credit/refusals';
import type { MarketState } from '@/lib/credit/ltv';
import { currentAnchor, currentAnchorFor, sharedAnchor, sharedAnchorFor, sharedCatalogAnchors, type AnchorView } from '@/lib/price/service';
import { getQuote } from '@/lib/gateway/quotes';
import { SOURCES } from '@/lib/price/sources';
import {
  open, repay, addCollateral, planLiquidation, applySale, startingShares, startingCashMicro, START_CHOICES, DECIMALS, freeSharesOf,
  type Account, type Loan, type Event, type Fail, type PriceCtx, type SaleQuote,
} from './engine';
import { computePoolMetrics, validateEarnDeposit, validateEarnWithdraw, type PoolMetrics } from './earn';

export type Deps = {
  anchor: (symbol?: string) => Promise<AnchorView>;
  sharedAnchor: (symbol?: string) => Promise<AnchorView>;
  quoteSell: (sharesUnits: bigint, anchorNano: bigint, symbol?: string) => Promise<SaleQuote>;
  quoteBuy?: (usdMicro: bigint, anchorNano: bigint, symbol: string, listingId?: string) => Promise<SaleQuote>;
  now: () => Date;
  newId: () => string;
};

async function quoteUserId(): Promise<string | undefined> {
  return process.env.TM_QUOTE_USER_ID ?? (await db().select({ u: schema.borrowers.tmUserId }).from(schema.borrowers).limit(1))[0]?.u;
}

/**
 * A paper sale is priced by a real Gateway quote (free, moves nothing).
 * If the quote cannot be had, the sale is priced at the anchor less the measured spread and labelled "estimated".
 */
export async function liveQuoteSell(sharesUnits: bigint, anchorNano: bigint, now = new Date(), symbol: string = DEFAULT_SYMBOL): Promise<SaleQuote> {
  const asset = getCatalogAsset(symbol);
  const dec = asset?.decimals ?? DECIMALS;
  const listingId = asset?.listingId ?? SOURCES.tracker.listingId;
  try {
    const userId = await quoteUserId();
    if (!userId) throw new Error('no org user to quote for');
    const q = await getQuote({ userId, assetId: listingId, qty: formatUnits(sharesUnits, dec), qtyUnit: 'base', side: 'sell' });
    return { priceNano: parseUnits(q.price, 9), feeMicro: parseUnits(q.fee, 6), source: 'gateway-quote', quotedAt: now, raw: q };
  } catch {
    const spread = 75n; // bp under the anchor, measured 70-85 on the sell side (P0)
    const px = (anchorNano * (10_000n - spread)) / 10_000n;
    const gross = (sharesUnits * px) / 10n ** BigInt(dec + 3);
    return { priceNano: px, feeMicro: (gross * BigInt(PARAMS.feeBps)) / 10_000n, source: 'estimated', quotedAt: now };
  }
}

/** Live Gateway quote for buying a stock in USD (quote-unit order). Falls back cleanly to anchor + 25bp spread when unconfigured. */
export async function liveQuoteBuy(usdMicro: bigint, anchorNano: bigint, symbol: string, listingIdOverride?: string, now = new Date()): Promise<SaleQuote> {
  const asset = getCatalogAsset(symbol);
  const listingId = listingIdOverride ?? asset?.listingId;
  try {
    const userId = await quoteUserId();
    if (!userId || !listingId) throw new Error('no org user or listing id');
    const q = await getQuote({ userId, assetId: listingId, qty: formatUnits(usdMicro, 6), qtyUnit: 'quote', side: 'buy' });
    return { priceNano: parseUnits(q.price, 9), feeMicro: parseUnits(q.fee, 6), source: 'gateway-quote', quotedAt: now, raw: q };
  } catch {
    const spread = 25n;
    const px = (anchorNano * (10_000n + spread)) / 10_000n;
    return { priceNano: px, feeMicro: (usdMicro * BigInt(PARAMS.feeBps)) / 10_000n, source: 'estimated', quotedAt: now };
  }
}

export const defaultDeps: Deps = {
  anchor: (sym?: string) => (sym ? currentAnchorFor(sym) : currentAnchor()),
  sharedAnchor: (sym?: string) => (sym ? sharedAnchorFor(sym) : sharedAnchor()),
  quoteSell: (s, a, sym) => liveQuoteSell(s, a, new Date(), sym),
  quoteBuy: (u, a, sym, lid) => liveQuoteBuy(u, a, sym, lid),
  now: () => new Date(),
  newId: () => crypto.randomUUID(),
};

const ctx = (v: AnchorView): PriceCtx => ({ anchor: v.anchor, state: v.marketState });
const SIGNUPS_PER_IP_PER_DAY = 20;

const toLoan = (r: typeof schema.paperLoans.$inferSelect): Loan => ({
  id: r.id, accountId: r.accountId, symbol: (r as { symbol?: string }).symbol ?? DEFAULT_SYMBOL,
  status: r.status as Loan['status'], sharesUnits: r.sharesUnits, principalMicro: r.principalMicro,
  accruedMicro: r.accruedMicro, accrualAt: r.accrualAt, aprBps: r.aprBps, liqThresholdBps: r.liqThresholdBps, targetLtvBps: r.targetLtvBps,
  maxLtvBpsAtOpen: r.maxLtvBpsAtOpen, anchorNanoAtOpen: r.anchorNanoAtOpen, marketStateAtOpen: r.marketStateAtOpen as MarketState,
  openedAt: r.openedAt, closedAt: r.closedAt,
});

export const hashIp = (ip: string) => createHash('sha256').update('kedge-paper-ip:' + ip).digest('hex').slice(0, 32);

async function logEvents(accountId: string, loanId: string | null, evs: Event[], at: Date) {
  if (!evs.length) return;
  await db().insert(schema.paperEvents).values(evs.map(e => ({
    accountId, loanId, kind: e.kind, amountMicro: e.amountMicro ?? null, sharesUnits: e.sharesUnits ?? null, anchorNano: e.anchorNano ?? null,
    detail: e.detail ? JSON.parse(JSON.stringify(e.detail, (_, v) => (typeof v === 'bigint' ? v.toString() : v))) : null, createdAt: at,
  })));
}
async function logRefusal(accountId: string, r: Fail, inputs: unknown) {
  await db().insert(schema.paperEvents).values({ accountId, kind: 'refused', detail: JSON.parse(JSON.stringify({ code: r.code, message: r.message, inputs }, (_, v) => (typeof v === 'bigint' ? v.toString() : v))) });
}

export type Result<T> = ({ ok: true } & T) | Fail;

async function upsertHolding(accountId: string, symbol: string, deltaUnits: bigint) {
  const sym = symbol.toUpperCase();
  if (deltaUnits === 0n) return;
  if (deltaUnits > 0n) {
    await db().insert(schema.paperHoldings).values({ accountId, symbol: sym, sharesUnits: deltaUnits })
      .onConflictDoUpdate({
        target: [schema.paperHoldings.accountId, schema.paperHoldings.symbol],
        set: { sharesUnits: sql`${schema.paperHoldings.sharesUnits} + ${deltaUnits}`, updatedAt: new Date() },
      });
  } else {
    const abs = -deltaUnits;
    const upd = await db().update(schema.paperHoldings).set({
      sharesUnits: sql`${schema.paperHoldings.sharesUnits} - ${abs}`,
      updatedAt: new Date(),
    }).where(and(eq(schema.paperHoldings.accountId, accountId), eq(schema.paperHoldings.symbol, sym))).returning({ s: schema.paperHoldings.sharesUnits });
    if (upd.length === 0) throw new Error(`Missing holding row for ${sym}`);
  }
  if (sym === DEFAULT_SYMBOL) {
    await db().update(schema.paperAccounts).set({
      sharesUnits: sql`${schema.paperAccounts.sharesUnits} + ${deltaUnits}`,
    }).where(eq(schema.paperAccounts.id, accountId));
  }
}

export async function createAccount(
  a: { startUsd: number; ip: string; mode?: 'spyx' | 'cash' | 'balanced' },
  deps: Deps = defaultDeps,
): Promise<Result<{ accountId: string }>> {
  if (!(START_CHOICES as readonly number[]).includes(a.startUsd)) return { ok: false, code: 'BAD', message: `Choose a starting balance of ${START_CHOICES.map(x => '$' + x).join(', ')}.` };
  const mode = a.mode ?? 'spyx';
  const view = await deps.sharedAnchor(DEFAULT_SYMBOL);
  if (mode !== 'cash' && !view.anchor.ok) return { ok: false, code: 'BAD', message: 'Pricing is paused right now, so a paper account cannot be priced. Try again in a minute.' };
  const ipHash = hashIp(a.ip);
  const day = deps.now().toISOString().slice(0, 10);
  const key = 'paper:' + ipHash;
  const [row] = await db().insert(schema.previewWallets).values({ ipHash: key, day, count: 1 })
    .onConflictDoUpdate({ target: [schema.previewWallets.ipHash, schema.previewWallets.day], set: { count: sql`${schema.previewWallets.count} + 1` } }).returning();
  if (row.count > SIGNUPS_PER_IP_PER_DAY) return { ok: false, code: 'BAD', message: 'Too many paper accounts from this network today. Try again tomorrow.' };

  if (mode === 'cash') {
    const cashMicro = BigInt(a.startUsd) * 1_000_000n;
    const [acc] = await db().insert(schema.paperAccounts).values({ sharesUnits: 0n, cashMicro, startUsd: a.startUsd, ipHash }).returning({ id: schema.paperAccounts.id });
    await db().insert(schema.paperEvents).values({ accountId: acc.id, kind: 'account_open', amountMicro: cashMicro, detail: { startUsd: a.startUsd, mode: 'cash' } });
    return { ok: true, accountId: acc.id };
  }

  if (mode === 'balanced') {
    // 40% SPYX, 30% NVDAX (if live), 20% GLDX (if live), remainder as USDC cash so user can immediately buy, borrow, or earn!
    const anchors = await sharedCatalogAnchors();
    const spyxNano = view.anchor.ok ? view.anchor.priceNano : 0n;
    const nvdaNano = anchors.NVDAX?.anchor.ok ? anchors.NVDAX.anchor.priceNano : 0n;
    const gldNano = anchors.GLDX?.anchor.ok ? anchors.GLDX.anchor.priceNano : 0n;
    const spyxUsd = Math.floor(a.startUsd * 0.4);
    const nvdaUsd = nvdaNano > 0n ? Math.floor(a.startUsd * 0.3) : 0;
    const gldUsd = gldNano > 0n ? Math.floor(a.startUsd * 0.2) : 0;
    const cashUsd = a.startUsd - spyxUsd - nvdaUsd - gldUsd;
    const spyxShares = startingShares(spyxUsd, spyxNano);
    const [acc] = await db().insert(schema.paperAccounts).values({
      sharesUnits: spyxShares,
      cashMicro: BigInt(cashUsd) * 1_000_000n,
      startUsd: a.startUsd,
      ipHash,
    }).returning({ id: schema.paperAccounts.id });
    await db().insert(schema.paperHoldings).values([
      { accountId: acc.id, symbol: 'SPYX', sharesUnits: spyxShares },
      ...(nvdaUsd > 0 ? [{ accountId: acc.id, symbol: 'NVDAX', sharesUnits: startingShares(nvdaUsd, nvdaNano) }] : []),
      ...(gldUsd > 0 ? [{ accountId: acc.id, symbol: 'GLDX', sharesUnits: startingShares(gldUsd, gldNano) }] : []),
    ]);
    await db().insert(schema.paperEvents).values({
      accountId: acc.id, kind: 'account_open', sharesUnits: spyxShares, anchorNano: spyxNano,
      amountMicro: BigInt(cashUsd) * 1_000_000n, detail: { startUsd: a.startUsd, mode: 'balanced' },
    });
    return { ok: true, accountId: acc.id };
  }

  // Default 'spyx' mode (100% backwards-compatible with v2 + existing tests)
  const spyxPrice = view.anchor.ok ? view.anchor.priceNano : 0n;
  const shares = startingShares(a.startUsd, spyxPrice);
  const [acc] = await db().insert(schema.paperAccounts).values({ sharesUnits: shares, cashMicro: startingCashMicro(a.startUsd), startUsd: a.startUsd, ipHash }).returning({ id: schema.paperAccounts.id });
  await db().insert(schema.paperHoldings).values({ accountId: acc.id, symbol: DEFAULT_SYMBOL, sharesUnits: shares }).onConflictDoNothing();
  await db().insert(schema.paperEvents).values({ accountId: acc.id, kind: 'account_open', sharesUnits: shares, anchorNano: spyxPrice, detail: { startUsd: a.startUsd, mode: 'spyx' } });
  return { ok: true, accountId: acc.id };
}

export async function loadAccount(id: string) {
  const [a] = await db().select().from(schema.paperAccounts).where(eq(schema.paperAccounts.id, id)).limit(1);
  if (!a) return null;
  const [loans, holdingRows, earnRows] = await Promise.all([
    db().select().from(schema.paperLoans).where(eq(schema.paperLoans.accountId, id)).orderBy(schema.paperLoans.openedAt),
    db().select().from(schema.paperHoldings).where(eq(schema.paperHoldings.accountId, id)),
    db().select().from(schema.paperEarnPositions).where(eq(schema.paperEarnPositions.accountId, id)).limit(1),
  ]);
  const holdings: Record<string, bigint> = {};
  for (const h of holdingRows) holdings[h.symbol.toUpperCase()] = h.sharesUnits;
  // Backwards compatibility: legacy accounts without a paper_holdings row still have SPYX in paperAccounts.sharesUnits
  if (!(DEFAULT_SYMBOL in holdings) && a.sharesUnits > 0n) {
    holdings[DEFAULT_SYMBOL] = a.sharesUnits;
  }
  const account: Account = { id: a.id, sharesUnits: holdings[DEFAULT_SYMBOL] ?? a.sharesUnits, cashMicro: a.cashMicro, holdings };
  const earnDepositedMicro = earnRows[0]?.depositedMicro ?? 0n;
  return { account, startUsd: a.startUsd, loans: loans.map(toLoan), earnDepositedMicro };
}

export async function loadEvents(id: string, limit = 100) {
  return db().select().from(schema.paperEvents).where(eq(schema.paperEvents.accountId, id)).orderBy(sql`${schema.paperEvents.createdAt} desc`).limit(limit);
}

/** Aggregate live metrics of the two-sided Paper Earn Pool across all accounts. */
export async function loadPoolMetrics(anchorsBySymbol?: Record<string, AnchorView>): Promise<PoolMetrics> {
  const [earnAgg, openLoans] = await Promise.all([
    db().select({ total: sql<string>`coalesce(sum(${schema.paperEarnPositions.depositedMicro}), 0)` }).from(schema.paperEarnPositions),
    db().select().from(schema.paperLoans).where(eq(schema.paperLoans.status, 'open')),
  ]);
  const saverDepositsMicro = BigInt(earnAgg[0]?.total ?? '0');
  const loansInput = openLoans.map(l => {
    const sym = ((l as { symbol?: string }).symbol ?? DEFAULT_SYMBOL).toUpperCase();
    const av = anchorsBySymbol?.[sym];
    const priceNano = av?.anchor.ok ? av.anchor.priceNano : l.anchorNanoAtOpen;
    const collateralMicro = (l.sharesUnits * priceNano) / 10n ** BigInt(l.sharesDecimals + 3);
    return { principalMicro: l.principalMicro, aprBps: l.aprBps, collateralMicro };
  });
  return computePoolMetrics({ saverDepositsMicro, openLoans: loansInput });
}

/** Compare-and-set the loan, then apply the account + holding delta atomically. A lost race returns false and changes nothing. */
async function persist(before: Loan, after: Loan, accBefore: Account, accAfter: Account): Promise<boolean> {
  const sym = (before.symbol ?? DEFAULT_SYMBOL).toUpperCase();
  const upd = await db().update(schema.paperLoans).set({
    status: after.status, sharesUnits: after.sharesUnits, principalMicro: after.principalMicro, accruedMicro: after.accruedMicro,
    accrualAt: after.accrualAt, closedAt: after.closedAt, version: sql`${schema.paperLoans.version} + 1`,
  }).where(and(eq(schema.paperLoans.id, before.id), eq(schema.paperLoans.status, before.status),
    eq(schema.paperLoans.principalMicro, before.principalMicro), eq(schema.paperLoans.accruedMicro, before.accruedMicro),
    eq(schema.paperLoans.sharesUnits, before.sharesUnits))).returning({ id: schema.paperLoans.id });
  if (upd.length !== 1) return false;
  const dShares = freeSharesOf(accAfter, sym) - freeSharesOf(accBefore, sym);
  const dCash = accAfter.cashMicro - accBefore.cashMicro;
  try {
    if (dCash !== 0n) {
      await db().update(schema.paperAccounts).set({
        cashMicro: sql`${schema.paperAccounts.cashMicro} + ${dCash}`,
      }).where(eq(schema.paperAccounts.id, accAfter.id));
    }
    if (dShares !== 0n) {
      // Ensure holding row exists for legacy SPYX accounts before debiting
      if (sym === DEFAULT_SYMBOL && dShares < 0n) {
        await db().insert(schema.paperHoldings).values({ accountId: accAfter.id, symbol: sym, sharesUnits: freeSharesOf(accBefore, sym) }).onConflictDoNothing();
      }
      await upsertHolding(accAfter.id, sym, dShares);
    }
  } catch (e) {
    await db().update(schema.paperLoans).set({
      status: before.status, sharesUnits: before.sharesUnits, principalMicro: before.principalMicro, accruedMicro: before.accruedMicro,
      accrualAt: before.accrualAt, closedAt: before.closedAt,
    }).where(eq(schema.paperLoans.id, before.id));
    throw e;
  }
  return true;
}

const RACE: Fail = { ok: false, code: 'BAD', message: 'This loan just changed. Reload and try again.' };

export async function openLoan(
  a: { accountId: string; symbol?: string; principalMicro: bigint; sharesUnits?: bigint },
  deps: Deps = defaultDeps,
): Promise<Result<{ loanId: string }>> {
  const s = await loadAccount(a.accountId);
  if (!s) return { ok: false, code: 'BAD', message: 'Unknown paper account.' };
  const sym = (a.symbol ?? DEFAULT_SYMBOL).toUpperCase();
  const asset = getCatalogAsset(sym);
  if (!asset) return { ok: false, code: 'BAD', message: `${sym} is Buy & Hold only (not eligible as loan collateral).` };

  const [view, pool] = await Promise.all([deps.anchor(sym), loadPoolMetrics()]);
  const free = freeSharesOf(s.account, sym);
  const shares = a.sharesUnits ?? free;
  const openCount = s.loans.filter(l => l.status === 'open' || l.status === 'liquidating').length;
  const r = open({
    account: s.account,
    openLoans: openCount,
    principalMicro: a.principalMicro,
    sharesUnits: shares,
    price: ctx(view),
    now: deps.now(),
    id: deps.newId(),
    symbol: sym,
    risk: asset.risk,
    poolAvailableMicro: pool.availableMicro,
  });
  if (!r.ok) { await logRefusal(a.accountId, r, a); return r; }

  // Ensure legacy SPYX holding row exists before debit
  if (sym === DEFAULT_SYMBOL) {
    await db().insert(schema.paperHoldings).values({ accountId: a.accountId, symbol: sym, sharesUnits: free }).onConflictDoNothing();
  }
  await upsertHolding(a.accountId, sym, -shares);
  try {
    const l = r.loan;
    await db().insert(schema.paperLoans).values({
      id: l.id, accountId: l.accountId, symbol: sym, status: l.status, sharesUnits: l.sharesUnits, sharesDecimals: asset.decimals, principalMicro: l.principalMicro,
      accruedMicro: 0n, accrualAt: l.accrualAt, aprBps: l.aprBps, liqThresholdBps: l.liqThresholdBps, targetLtvBps: l.targetLtvBps,
      maxLtvBpsAtOpen: l.maxLtvBpsAtOpen, anchorNanoAtOpen: l.anchorNanoAtOpen, marketStateAtOpen: l.marketStateAtOpen, openedAt: l.openedAt,
    });
  } catch (e) {
    await upsertHolding(a.accountId, sym, shares);
    throw e;
  }
  await db().update(schema.paperAccounts).set({ cashMicro: sql`${schema.paperAccounts.cashMicro} + ${a.principalMicro}` }).where(eq(schema.paperAccounts.id, a.accountId));
  await logEvents(a.accountId, r.loan.id, [r.event], deps.now());
  return { ok: true, loanId: r.loan.id };
}

/** Buy or sell any curated or Gateway stock in the paper account using live Gateway quotes + Anchored Price Guard (R13) + No-Leverage Guard (R6). */
export async function tradeAsset(
  a: { accountId: string; symbol: string; side: 'buy' | 'sell'; amountMicro?: bigint; sharesUnits?: bigint; listingId?: string; bypassGuard?: boolean },
  deps: Deps = defaultDeps,
): Promise<Result<{ symbol: string; sharesUnits: string; amountMicro: string; priceNano: string; source: string; guardOverBps: number }>> {
  const s = await loadAccount(a.accountId);
  if (!s) return { ok: false, code: 'BAD', message: 'Unknown paper account.' };
  const sym = a.symbol.toUpperCase();
  const asset = getCatalogAsset(sym);
  const dec = asset?.decimals ?? DECIMALS;
  const now = deps.now();

  const av = asset ? await deps.sharedAnchor(sym) : null;
  const anchorNano = av?.anchor.ok ? av.anchor.priceNano : 0n;

  if (a.side === 'buy') {
    const spend = a.amountMicro ?? 0n;
    if (spend < 1_000_000n) return { ok: false, code: 'BAD', message: 'Minimum order is $1.00.' };
    if (spend > s.account.cashMicro) return { ok: false, code: 'BAD', message: 'Not enough USDC in your account for that buy.' };
    // R6: Borrowed dollars cannot buy stocks!
    const openPrincipal = s.loans.filter(l => l.status === 'open').reduce((t, l) => t + l.principalMicro, 0n);
    const ownCash = s.account.cashMicro > openPrincipal ? s.account.cashMicro - openPrincipal : 0n;
    if (openPrincipal > 0n && spend > ownCash) {
      const ref = refusals.noLeverage(ownCash);
      await logRefusal(a.accountId, ref, { symbol: sym, spend });
      return ref;
    }

    const q = deps.quoteBuy
      ? await deps.quoteBuy(spend, anchorNano > 0n ? anchorNano : 100_000_000_000n, sym, a.listingId ?? asset?.listingId)
      : await liveQuoteBuy(spend, anchorNano > 0n ? anchorNano : 100_000_000_000n, sym, a.listingId ?? asset?.listingId, now);

    if (q.priceNano <= 0n) return { ok: false, code: 'BAD', message: `Could not fetch a live price for ${sym}.` };

    let overBps = 0n;
    if (anchorNano > 0n) {
      const g = buyGuardOk(q.priceNano, anchorNano);
      overBps = g.overBps;
      if (!g.ok && !a.bypassGuard) {
        const ref = refusals.buyPriceGuard(sym, g.overBps);
        await logRefusal(a.accountId, ref, { symbol: sym, quoteNano: q.priceNano, anchorNano, overBps: g.overBps });
        return ref;
      }
    }

    const netSpend = spend > q.feeMicro ? spend - q.feeMicro : 0n;
    const boughtUnits = (netSpend * 10n ** BigInt(dec + 3)) / q.priceNano;
    if (boughtUnits <= 0n) return { ok: false, code: 'BAD', message: 'Order size is too small to receive shares.' };

    await db().update(schema.paperAccounts).set({
      cashMicro: sql`${schema.paperAccounts.cashMicro} - ${spend}`,
    }).where(eq(schema.paperAccounts.id, a.accountId));
    await upsertHolding(a.accountId, sym, boughtUnits);
    await logEvents(a.accountId, null, [{
      kind: 'buy',
      amountMicro: spend,
      sharesUnits: boughtUnits,
      anchorNano: anchorNano > 0n ? anchorNano : q.priceNano,
      detail: { symbol: sym, executionPriceNano: q.priceNano.toString(), feeMicro: q.feeMicro.toString(), source: q.source, guardOverBps: Number(overBps) },
    }], now);

    return { ok: true, symbol: sym, sharesUnits: boughtUnits.toString(), amountMicro: spend.toString(), priceNano: q.priceNano.toString(), source: q.source, guardOverBps: Number(overBps) };
  }

  // SELL
  const free = freeSharesOf(s.account, sym);
  const sellUnits = a.sharesUnits ?? 0n;
  if (sellUnits <= 0n) return { ok: false, code: 'BAD', message: 'Enter how many shares to sell.' };
  if (sellUnits > free) {
    const hasPledged = s.loans.some(l => l.status === 'open' && (l.symbol ?? DEFAULT_SYMBOL).toUpperCase() === sym);
    if (hasPledged) {
      const ref = refusals.pledgedShares();
      await logRefusal(a.accountId, ref, { symbol: sym, sellUnits });
      return ref;
    }
    return { ok: false, code: 'BAD', message: `You do not have that many free ${sym} shares.` };
  }
  const q = await deps.quoteSell(sellUnits, anchorNano > 0n ? anchorNano : 100_000_000_000n, sym);
  const gross = (sellUnits * q.priceNano) / 10n ** BigInt(dec + 3);
  const proceeds = gross > q.feeMicro ? gross - q.feeMicro : 0n;
  if (proceeds <= 0n) return { ok: false, code: 'BAD', message: 'Sale proceeds would be zero after fees.' };

  if (sym === DEFAULT_SYMBOL) {
    await db().insert(schema.paperHoldings).values({ accountId: a.accountId, symbol: sym, sharesUnits: free }).onConflictDoNothing();
  }
  await upsertHolding(a.accountId, sym, -sellUnits);
  await db().update(schema.paperAccounts).set({
    cashMicro: sql`${schema.paperAccounts.cashMicro} + ${proceeds}`,
  }).where(eq(schema.paperAccounts.id, a.accountId));
  await logEvents(a.accountId, null, [{
    kind: 'sell',
    amountMicro: proceeds,
    sharesUnits: sellUnits,
    anchorNano: anchorNano > 0n ? anchorNano : q.priceNano,
    detail: { symbol: sym, executionPriceNano: q.priceNano.toString(), feeMicro: q.feeMicro.toString(), source: q.source },
  }], now);

  return { ok: true, symbol: sym, sharesUnits: sellUnits.toString(), amountMicro: proceeds.toString(), priceNano: q.priceNano.toString(), source: q.source, guardOverBps: 0 };
}

/** Deposit USDC into the two-sided Earn Pool. */
export async function depositToEarn(a: { accountId: string; amountMicro: bigint }, deps: Deps = defaultDeps): Promise<Result<{ depositedMicro: string }>> {
  const s = await loadAccount(a.accountId);
  if (!s) return { ok: false, code: 'BAD', message: 'Unknown paper account.' };
  const v = validateEarnDeposit(s.account.cashMicro, a.amountMicro);
  if (!v.ok) return { ok: false, code: 'BAD', message: v.message };

  await db().update(schema.paperAccounts).set({
    cashMicro: sql`${schema.paperAccounts.cashMicro} - ${a.amountMicro}`,
  }).where(eq(schema.paperAccounts.id, a.accountId));
  await db().insert(schema.paperEarnPositions).values({ accountId: a.accountId, depositedMicro: a.amountMicro })
    .onConflictDoUpdate({
      target: schema.paperEarnPositions.accountId,
      set: { depositedMicro: sql`${schema.paperEarnPositions.depositedMicro} + ${a.amountMicro}`, updatedAt: deps.now() },
    });
  await logEvents(a.accountId, null, [{ kind: 'earn_deposit', amountMicro: a.amountMicro }], deps.now());
  return { ok: true, depositedMicro: (s.earnDepositedMicro + a.amountMicro).toString() };
}

/** Withdraw USDC from the two-sided Earn Pool (guarded by real pool available liquidity). */
export async function withdrawFromEarn(a: { accountId: string; amountMicro: bigint }, deps: Deps = defaultDeps): Promise<Result<{ depositedMicro: string }>> {
  const s = await loadAccount(a.accountId);
  if (!s) return { ok: false, code: 'BAD', message: 'Unknown paper account.' };
  const pool = await loadPoolMetrics();
  const v = validateEarnWithdraw(s.earnDepositedMicro, pool.availableMicro, a.amountMicro);
  if (!v.ok) return { ok: false, code: 'BAD', message: v.message };

  await db().update(schema.paperEarnPositions).set({
    depositedMicro: sql`${schema.paperEarnPositions.depositedMicro} - ${a.amountMicro}`,
    updatedAt: deps.now(),
  }).where(eq(schema.paperEarnPositions.accountId, a.accountId));
  await db().update(schema.paperAccounts).set({
    cashMicro: sql`${schema.paperAccounts.cashMicro} + ${a.amountMicro}`,
  }).where(eq(schema.paperAccounts.id, a.accountId));
  await logEvents(a.accountId, null, [{ kind: 'earn_withdraw', amountMicro: a.amountMicro }], deps.now());
  return { ok: true, depositedMicro: (s.earnDepositedMicro - a.amountMicro).toString() };
}

async function loadFor(accountId: string, loanId: string) {
  const s = await loadAccount(accountId);
  const loan = s?.loans.find(l => l.id === loanId);
  return s && loan ? { s, loan } : null;
}

export async function repayLoan(a: { accountId: string; loanId: string; amountMicro: bigint; all?: boolean }, deps: Deps = defaultDeps): Promise<Result<{ closed: boolean }>> {
  const f = await loadFor(a.accountId, a.loanId);
  if (!f) return { ok: false, code: 'BAD', message: 'Unknown loan.' };
  const r = repay({ account: f.s.account, loan: f.loan, amountMicro: a.amountMicro, all: a.all, now: deps.now() });
  if (!r.ok) { await logRefusal(a.accountId, r, a); return r; }
  if (!(await persist(f.loan, r.loan, f.s.account, r.account))) return RACE;
  await logEvents(a.accountId, a.loanId, r.events, deps.now());
  return { ok: true, closed: r.loan.status === 'closed' };
}

export async function addLoanCollateral(a: { accountId: string; loanId: string; sharesUnits: bigint }, deps: Deps = defaultDeps): Promise<Result<object>> {
  const f = await loadFor(a.accountId, a.loanId);
  if (!f) return { ok: false, code: 'BAD', message: 'Unknown loan.' };
  const r = addCollateral({ account: f.s.account, loan: f.loan, sharesUnits: a.sharesUnits });
  if (!r.ok) { await logRefusal(a.accountId, r, a); return r; }
  if (!(await persist(f.loan, r.loan, f.s.account, r.account))) return RACE;
  await logEvents(a.accountId, a.loanId, r.events, deps.now());
  return { ok: true };
}

export type SweepLine = { loanId: string; action: 'ok' | 'paused' | 'sold' | 'refused' | 'race'; refusal?: Refusal };

/** Check every open loan of one account (or all accounts when id is null) and run the sale if the loan is past its threshold. Multi-asset aware. */
export async function sweep(accountId: string | null, deps: Deps = defaultDeps): Promise<SweepLine[]> {
  const rows = await db().select().from(schema.paperLoans)
    .where(accountId ? and(eq(schema.paperLoans.accountId, accountId), eq(schema.paperLoans.status, 'open')) : eq(schema.paperLoans.status, 'open'));
  if (!rows.length) return [];

  // Fetch each distinct collateral symbol's live anchor once
  const symbols = [...new Set(rows.map(r => ((r as { symbol?: string }).symbol ?? DEFAULT_SYMBOL).toUpperCase()))];
  const views = new Map<string, AnchorView>();
  await Promise.all(symbols.map(async sym => { views.set(sym, await deps.anchor(sym)); }));

  const lines: SweepLine[] = [];
  for (const row of rows) {
    const loan = toLoan(row);
    const sym = (loan.symbol ?? DEFAULT_SYMBOL).toUpperCase();
    const view = views.get(sym)!;
    const now = deps.now();
    const plan = planLiquidation(loan, ctx(view), now);
    if (plan.kind === 'none') { lines.push({ loanId: loan.id, action: 'ok' }); continue; }
    if (plan.kind === 'paused') { lines.push({ loanId: loan.id, action: 'paused', refusal: plan.refusal }); continue; }
    if (!view.anchor.ok) continue;
    const loaded = await loadAccount(loan.accountId);
    if (!loaded) continue;
    const account = loaded.account;
    const quote = await deps.quoteSell(plan.sellShares, view.anchor.priceNano, sym);
    const r = applySale({ account, loan, plan, quote, anchorNano: view.anchor.priceNano, now });
    if (!r.ok) { await logRefusal(loan.accountId, r, { loanId: loan.id }); lines.push({ loanId: loan.id, action: 'refused', refusal: r as Refusal }); continue; }
    if (!(await persist(loan, r.loan, account, r.account))) { lines.push({ loanId: loan.id, action: 'race' }); continue; }
    await logEvents(loan.accountId, loan.id, r.events, now);
    lines.push({ loanId: loan.id, action: 'sold' });
  }
  return lines;
}
