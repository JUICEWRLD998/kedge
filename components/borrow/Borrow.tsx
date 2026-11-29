'use client';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { PARAMS } from '@/lib/credit/params';
import { valueMicro as valueOf, maxBorrowMicro, maxLtvBps } from '@/lib/credit/ltv';
import { debtMicro, interestMicro } from '@/lib/credit/interest';
import { formatUnits, formatUsd, parseUsdc } from '@/lib/credit/money';
import { usd2, usdN, sharesText, secsLabel } from '@/lib/ui/format';
import type { AnchorJson } from '@/lib/price/json';
import type { HomeData } from '@/lib/home/data';
import { dur, ease } from '@/lib/motion';
import { PriceChart, type ChartPoint } from '@/components/ui/PriceChart';
import { PriceSources } from '@/components/ui/PriceSources';
import { HealthBar } from '@/components/ui/HealthBar';
import { Receipts, type ReceiptRow } from '@/components/ui/Receipts';
import { Money, AlertIcon } from '@/components/ui/Money';
import { WalletCard } from './WalletCard';
import k from '@/components/ui/kit.module.css';
import s from './Borrow.module.css';

const DEC = 8;
/** The preview's starting holding: $1,900 of S&P 500, Vanguard's median hardship withdrawal (PICK.md, E30). */
const PREVIEW_HOLDING_USD = '1900';

type Loan = { id: string | null; principalMicro: bigint; sharesUnits: bigint; openedAt: number };
type Phase = 'pick' | 'sending' | 'held' | 'repaying' | 'repaid';
type Refusal = { code: string; message: string };
type Range = '1d' | '1w';
type Chart = { status: 'loading' | 'ok' | 'error'; points: ChartPoint[] };

const clean = (t: string) => t.replace(/[$,\s]/g, '');
// Rounded UP, so the stated dollars are never shown as a cent less.
const sharesFor = (usdMicro: bigint, priceNano: bigint) => (priceNano > 0n ? (usdMicro * 10n ** BigInt(DEC + 3) + priceNano - 1n) / priceNano : 0n);
// The share price (nano-USD) at which a debt reaches the sale line: debt = 70% of shares x price.
const salePriceOf = (debt: bigint, units: bigint) => (units > 0n && debt > 0n ? (debt * 10n ** BigInt(DEC + 3) * 10_000n) / (units * BigInt(PARAMS.liqLtvBps)) : 0n);
const dropOf = (priceNano: bigint, saleNano: bigint) => (priceNano > 0n && saleNano > 0n ? Number(((priceNano - saleNano) * 10_000n) / priceNano) : 0);
const dollars = (x: number) => `$${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (t: number, range: Range) =>
  new Date(t).toLocaleString('en-US', range === '1d'
    ? { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }
    : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
const swap = {
  initial: { opacity: 0, transform: 'translateY(6px)' },
  animate: { opacity: 1, transform: 'translateY(0px)' },
  exit: { opacity: 0, transform: 'translateY(-4px)' },
  transition: { duration: dur.base, ease: ease.out },
};

/** Money that counts up to its value once, after the loan opens. */
function Counting({ micro, play }: { micro: bigint; play: boolean }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(play && !reduce ? 0 : Number(micro));
  const text = useTransform(mv, v => usd2(BigInt(Math.round(v))));
  useEffect(() => {
    if (reduce) { mv.set(Number(micro)); return; }
    const c = animate(mv, Number(micro), { duration: 0.6, ease: ease.out, delay: play ? 0.15 : 0 });
    return () => c.stop();
  }, [micro, mv, play, reduce]);
  return <motion.span className="num">{text}</motion.span>;
}

export function Borrow({ data }: { data: HomeData }) {
  const live = data.mode === 'live';
  const [anchor, setAnchor] = useState<AnchorJson | null>(data.anchor);
  const [fetchedAt, setFetchedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());

  // Live prices: the anchor every 5 s (the route caches 5 s), and a 1 s clock for ages and the debt.
  useEffect(() => {
    let on = true;
    const pull = async () => {
      try {
        const r = await fetch('/api/anchor', { cache: 'no-store' });
        const j = (await r.json()) as AnchorJson;
        if (on) { setAnchor(j); setFetchedAt(Date.now()); }
      } catch { /* the last anchor stays, and its age keeps counting */ }
    };
    const a = setInterval(pull, 5000);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { on = false; clearInterval(a); clearInterval(t); };
  }, []);

  // The chart: perp history in SPYX dollars, refreshed each minute.
  const [range, setRange] = useState<Range>('1d');
  const [chart, setChart] = useState<Chart>({ status: 'loading', points: [] });
  const [scrub, setScrub] = useState<ChartPoint | null>(null);
  useEffect(() => {
    let on = true;
    const pull = async () => {
      try {
        const j = await (await fetch(`/api/chart?range=${range}`, { cache: 'no-store' })).json();
        if (on) setChart(j.ok ? { status: 'ok', points: j.points } : c => ({ ...c, status: c.points.length ? 'ok' : 'error' }));
      } catch { if (on) setChart(c => ({ ...c, status: c.points.length ? 'ok' : 'error' })); }
    };
    setChart(c => ({ ...c, status: 'loading' }));
    pull();
    const t = setInterval(pull, 60_000);
    return () => { on = false; clearInterval(t); };
  }, [range]);

  const priceNano = anchor && anchor.ok ? BigInt(anchor.priceNano) : 0n;
  const state = anchor?.marketState ?? 'closed';
  const perpAge = anchor?.inputs.find(i => i.name === 'perp')?.ageS ?? null;
  const ageNow = perpAge === null ? null : perpAge + Math.max(0, Math.floor((now - fetchedAt) / 1000));

  // Shares: live reads the builder wallet; preview takes the visitor's own number, in dollars, at today's anchor.
  const [holdingText, setHoldingText] = useState('1,900');
  const [shares, setShares] = useState<bigint>(() => {
    if (live) return data.openLoan ? BigInt(data.openLoan.sharesUnits) : BigInt(data.freeUnits ?? '0');
    return sharesFor(parseUsdc(PREVIEW_HOLDING_USD), priceNano);
  });
  useEffect(() => { // the first anchor may arrive after first paint
    if (!live && shares === 0n && priceNano > 0n) {
      try { setShares(sharesFor(parseUsdc(clean(holdingText) || '0'), priceNano)); } catch { /* ignore */ }
    }
  }, [priceNano]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = priceNano > 0n ? valueOf(shares, priceNano, DEC) : 0n;
  // Limits are shown and lent in whole cents, rounded down, so a shown limit never exceeds the real one.
  const limit = (maxBorrowMicro(value, state) / 10_000n) * 10_000n;
  const limitBps = maxLtvBps(state);

  const [phase, setPhase] = useState<Phase>(live && data.openLoan ? 'held' : 'pick');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [amount, setAmount] = useState<bigint>(() => (live && data.openLoan ? BigInt(data.openLoan.principalMicro) : limit));
  const [amountText, setAmountText] = useState(() => usd2(limit).slice(1));
  const touched = useRef(false);
  // Until the visitor changes it, the amount follows today's limit: the first thing they see is how much they can take.
  useEffect(() => {
    if (touched.current || phaseRef.current !== 'pick') return;
    setAmount(limit);
    setAmountText(usd2(limit).slice(1));
  }, [limit]);

  const [loan, setLoan] = useState<Loan | null>(() => live && data.openLoan
    ? { id: data.openLoan.id, principalMicro: BigInt(data.openLoan.principalMicro), sharesUnits: BigInt(data.openLoan.sharesUnits), openedAt: Date.parse(data.openLoan.openedAt) }
    : null);
  const [justHeld, setJustHeld] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [paid, setPaid] = useState<{ micro: bigint; secs: number } | null>(null);

  const setTo = (a: bigint) => { setAmount(a); setAmountText(usd2(a).slice(1)); };
  const limitCents = Number(limit / 10_000n);
  const amountCents = Number(amount / 10_000n);
  const onRange = (v: number) => {
    touched.current = true;
    setRefusal(null);
    setTo(v >= limitCents ? limit : BigInt(v) * 10_000n);
  };
  const onMax = () => { touched.current = false; setRefusal(null); setTo(limit); };
  const onType = (t: string) => {
    touched.current = true;
    setRefusal(null);
    setAmountText(t);
    try { setAmount(parseUsdc(clean(t) || '0')); } catch { /* keep the last good amount while typing */ }
  };
  const onHolding = (t: string) => {
    setHoldingText(t);
    try {
      setShares(sharesFor(parseUsdc(clean(t) || '0'), priceNano));
      touched.current = false; // a new holding puts the amount back on the limit
      setRefusal(null);
    } catch { /* ignore until it parses */ }
  };

  const secs = loan ? Math.max(0, Math.floor((now - loan.openedAt) / 1000)) : 0;
  const debt = loan ? debtMicro(loan.principalMicro, secs) : 0n;
  const interest = loan ? interestMicro(loan.principalMicro, secs, PARAMS.aprBps) : 0n;
  const loanValue = loan && priceNano > 0n ? valueOf(loan.sharesUnits, priceNano, DEC) : value;
  const pickPhase = phase === 'pick' || phase === 'sending';
  const pickBps = value > 0n ? Number((amount * 10_000n) / value) : 0;
  const heldBps = loanValue > 0n ? Number((debt * 10_000n) / loanValue) : 0;
  const over = phase === 'pick' && amount > limit;
  const daily = (amount * BigInt(PARAMS.aprBps)) / 10_000n / 365n;
  const salePick = salePriceOf(amount, shares);
  const saleHeld = loan ? salePriceOf(debt, loan.sharesUnits) : 0n;
  const noShares = live && shares === 0n && !loan;
  const priceDown = !anchor || !anchor.ok;

  const borrow = async (ask: bigint = amount, retried = false): Promise<void> => {
    if (!retried && phase !== 'pick') return;
    setRefusal(null);
    setPhase('sending');
    try {
      const principal = formatUsd(ask, 2).slice(1);
      const r = live
        ? await fetch('/api/loans', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ borrowerId: data.borrowerId, mode: 'live', principal }) })
        : await fetch('/api/preview/borrow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shares: formatUnits(shares, DEC), principal }) });
      const j = await r.json();
      if (!r.ok || !j.ok) {
        // The price moved between the page's last poll and the check: offer the new limit instead of a dead end.
        const fresh = (j.code === 'R3' || j.code === 'R4') && j.maxMicro ? (BigInt(j.maxMicro) / 10_000n) * 10_000n : null;
        const moved = fresh !== null && fresh > 0n && ask <= limit && ask > fresh && ask - fresh <= ask / 100n;
        // A visitor who left the amount on the limit asked for the limit: take the fresh one once, without a dead end.
        if (moved && !touched.current && !retried) { setTo(fresh!); return borrow(fresh!, true); }
        if (moved) {
          setTo(fresh!);
          setRefusal({ code: j.code, message: `The price moved a moment ago, so the limit is now ${usd2(fresh)}. The amount is updated: press Borrow again.` });
        } else setRefusal({ code: j.code ?? 'Error', message: j.message ?? j.error ?? 'Kedge could not open this loan.' });
        setPhase('pick');
        return;
      }
      setLoan({ id: live ? j.loanId : null, principalMicro: ask, sharesUnits: shares, openedAt: Date.now() });
      setJustHeld(true);
      setPhase('held');
    } catch {
      setRefusal({ code: 'Network', message: 'Kedge did not answer. Check your connection and press Borrow again.' });
      setPhase('pick');
    }
  };

  const repay = async () => {
    if (phase !== 'held' || !loan) return;
    setRefusal(null);
    setPhase('repaying');
    const atSecs = Math.max(0, Math.floor((Date.now() - loan.openedAt) / 1000));
    if (live && loan.id) {
      try {
        const r = await fetch(`/api/loans/${loan.id}/repay`, { method: 'POST' });
        const j = await r.json();
        if (!r.ok || !j.ok) { setRefusal({ code: 'Repay', message: j.message ?? 'Repayment did not land.' }); setPhase('held'); return; }
        setPaid({ micro: BigInt(j.paidMicro), secs: atSecs });
      } catch { setRefusal({ code: 'Network', message: 'Kedge did not answer. Your loan is still open; press Repay again.' }); setPhase('held'); return; }
    } else {
      setPaid({ micro: debtMicro(loan.principalMicro, atSecs), secs: atSecs });
    }
    setJustHeld(false);
    setPhase('repaid');
  };

  const again = () => {
    setLoan(null); setPaid(null); setRefusal(null); touched.current = false;
    if (live) setShares(BigInt(data.freeUnits ?? '0'));
    setTo(limit);
    setPhase('pick');
  };

  // Chart header: the hovered point, else the live anchor.
  const pts = chart.points;
  const chg = pts.length > 1 ? ((pts[pts.length - 1].p - pts[0].p) / pts[0].p) * 100 : null;
  const shownPrice = scrub ? scrub.p : priceNano > 0n ? Number(priceNano) / 1e9 : pts.length ? pts[pts.length - 1].p : null;

  const activity: ReceiptRow[] = useMemo(() => {
    if (!loan) return [];
    const at = new Date(loan.openedAt).toISOString();
    const rows: ReceiptRow[] = [
      { kind: 'pledge', ledgerOnly: true, amountMicro: null, qty: loan.sharesUnits.toString(), explorerUrl: null, at },
      { kind: 'disburse', ledgerOnly: true, amountMicro: loan.principalMicro.toString(), qty: null, explorerUrl: null, at },
    ];
    if (paid) {
      const end = new Date(loan.openedAt + paid.secs * 1000).toISOString();
      rows.push({ kind: 'repay', ledgerOnly: true, amountMicro: paid.micro.toString(), qty: null, explorerUrl: null, at: end });
      rows.push({ kind: 'release', ledgerOnly: true, amountMicro: null, qty: loan.sharesUnits.toString(), explorerUrl: null, at: end });
    }
    return rows;
  }, [loan, paid]);

  const endState = phase === 'held' && loan
    ? `You borrowed ${usd2(loan.principalMicro)}. Your ${sharesText(loan.sharesUnits)} stay in your wallet, held. Repay any time.`
    : phase === 'repaid' && paid && loan ? `Repaid ${usdN(paid.micro, 6)}. Your ${sharesText(loan.sharesUnits)} are released.` : '';

  const hint = noShares ? (data.pilot ? 'This wallet holds no SPYX yet. Send some to the address in Your wallet below, then refresh.' : 'This wallet holds no unpledged SPYX. Buy some in the Gateway app first.')
    : priceDown ? 'Waiting for a price.'
    : over ? `That is over the limit of ${usd2(limit)}.`
    : `${limitBps / 100}% of your shares' value while NYSE is ${state}.`;

  return (
    <main className={s.page} data-phase={phase}>
      <div className={s.head}>
        <div>
          <h1 className={s.title}>Borrow</h1>
          <p className={s.lede}>Get cash against your S&amp;P 500 shares without selling them. When NYSE is closed, Kedge prices from the live S&amp;P 500 perp and lends less.</p>
        </div>
        <span className={k.badge} data-tone={live ? 'positive' : 'info'}>
          <span className={k.badgeDot} aria-hidden="true" />{live ? (data.pilot ? 'Live pilot: your wallet' : 'Live: builder wallet') : 'Preview: nothing is lent'}
        </span>
      </div>
      {data.error ? <div className={`${k.alert} ${s.topAlert}`} role="alert"><AlertIcon /><span>{data.error}</span></div> : null}

      <div className={s.grid} data-activity={loan ? '' : undefined} data-wallet={!live || data.pilot ? '' : undefined}>
        <section className={`${k.card} ${s.asset}`} aria-labelledby="asset-title">
          <div className={s.assetHead}>
            <div className={s.ticker}>
              <span className={s.tile} aria-hidden="true">SPY</span>
              <div>
                <h2 id="asset-title" className={s.name}>S&amp;P 500 tracker</h2>
                <p className={s.sub}>SPYX on True Markets</p>
              </div>
            </div>
            <div className={k.segmented} role="group" aria-label="Chart range">
              {(['1d', '1w'] as Range[]).map(r => (
                <button key={r} type="button" className={k.segment} aria-pressed={range === r} onClick={() => setRange(r)}>{r === '1d' ? '1D' : '1W'}</button>
              ))}
            </div>
          </div>
          <div className={s.priceBlock}>
            <p className={`${s.price} num`}>{shownPrice !== null ? dollars(shownPrice) : '—'}</p>
            <p className={s.change}>
              {scrub ? <span className={s.muted}>{when(scrub.t, range)}</span> : (
                <>
                  {chg !== null ? (
                    <span className={chg >= 0 ? s.up : s.down}>
                      <span aria-hidden="true">{chg >= 0 ? '▲' : '▼'}</span> {chg >= 0 ? '+' : '−'}{Math.abs(chg).toFixed(2)}%
                    </span>
                  ) : null}
                  <span className={s.muted}>{range === '1d' ? 'Past 24 hours' : 'Past week'}</span>
                </>
              )}
            </p>
          </div>
          <div className={s.chartWrap}>
            <PriceChart
              points={pts}
              tone={chg !== null && chg < 0 ? 'down' : 'up'}
              label={`SPYX price, ${range === '1d' ? 'past 24 hours' : 'past week'}`}
              onScrub={setScrub}
              empty={chart.status === 'error' ? 'The price history is unavailable right now.' : 'Loading the price history'}
            />
          </div>
          <p className={s.caption}>
            {priceDown ? 'The live price is paused.' : <>Live price updated <span className="num">{ageNow ?? 0} s</span> ago.</>} The chart shows the S&amp;P 500 perp in SPYX dollars.
          </p>
        </section>

        <section className={`${k.card} ${s.stats}`} aria-label="Your position">
          <div className={s.statsGrid}>
            <div className={s.cell}>
              {live ? (
                <>
                  <p className={k.statLabel}>Your SPYX</p>
                  <p className={k.statValue}>{priceNano > 0n ? usd2(value) : '—'}</p>
                  <p className={`${k.statSub} num`}>{sharesText(shares)}</p>
                </>
              ) : (
                <>
                  <label className={k.statLabel} htmlFor="holding">Your SPYX, in dollars</label>
                  <div className={`${k.field} ${s.holding}`}>
                    <span className={k.fieldAffix} aria-hidden="true">$</span>
                    <input id="holding" inputMode="decimal" autoComplete="off" value={holdingText} onChange={e => onHolding(e.target.value)} disabled={!pickPhase} />
                  </div>
                  <p className={`${k.statSub} num`}>{priceNano > 0n ? sharesText(shares) : 'Waiting for a price'}</p>
                </>
              )}
            </div>
            <div className={s.cell}>
              <p className={k.statLabel}>Borrow limit</p>
              <p className={k.statValue}>{priceNano > 0n ? usd2(limit) : '—'}</p>
              <p className={k.statSub}>{limitBps / 100}% of your shares</p>
            </div>
            <div className={s.cell}>
              <p className={k.statLabel}>Sale line</p>
              <p className={k.statValue}>{PARAMS.liqLtvBps / 100}%</p>
              <p className={k.statSub}>Loan-to-value</p>
            </div>
            <div className={s.cell}>
              <p className={k.statLabel}>Interest</p>
              <p className={k.statValue}>{PARAMS.aprBps / 100}% APR</p>
              <p className={k.statSub}>Charged by the second</p>
            </div>
          </div>
        </section>

        {live && !data.pilot ? null : <div className={s.wallet}><WalletCard pilotId={data.pilot ? data.borrowerId : null} /></div>}

        {loan ? (
          <section className={`${k.card} ${s.activity}`} aria-labelledby="activity-title">
            <div className={k.cardHead}>
              <h2 id="activity-title" className={k.cardTitle}>Activity</h2>
              {live && loan.id ? <Link className={k.link} href={`/loan/${loan.id}`}>Loan details</Link> : <span className={k.cardMeta}>This session</span>}
            </div>
            <div className={k.cardBody}><Receipts rows={activity} preview={!live} /></div>
          </section>
        ) : null}

        <section className={`${k.card} ${s.sources}`} aria-labelledby="sources-title">
          <div className={k.cardHead}>
            <h2 id="sources-title" className={k.cardTitle}>How SPYX is priced</h2>
            {anchor && anchor.ok ? <span className={k.badge}>{anchor.method === 'perp' ? 'Perp × Friday ratio' : 'Median of fresh prices'}</span> : null}
          </div>
          <div className={k.cardBody}>
            {anchor ? <PriceSources anchor={anchor} /> : <p className={s.muted}>The price inputs are unavailable right now.</p>}
          </div>
          <p className={k.cardFoot}>
            {state === 'closed'
              ? 'NYSE is closed, so token prices are not used: their last trade can be hours old. The perp is scaled by its ratio to SPYX at Friday’s close.'
              : 'NYSE is open: the price is the median of the perp-implied price and fresh token prices.'}
          </p>
        </section>

        <section className={`${k.card} ${s.order}`} aria-labelledby="order-title">
          <AnimatePresence mode="wait" initial={false}>
            {pickPhase ? (
              <motion.div key="pick" {...swap}>
                <div className={k.cardHead}>
                  <h2 id="order-title" className={k.cardTitle}>Borrow USDC</h2>
                  <span className={`${k.cardMeta} num`}>{priceNano > 0n && !noShares ? `Up to ${usd2(limit)}` : ''}</span>
                </div>
                <div className={k.cardBody}>
                  <div className={s.amountTop}>
                    <label htmlFor="amount" className={s.label}>Amount</label>
                    <button type="button" className={`${k.btn} ${k.ghost} ${k.sm}`} onClick={onMax} disabled={phase !== 'pick' || limit === 0n}>Max</button>
                  </div>
                  <div className={s.amountRow} data-over={over || undefined}>
                    <span className={s.dollar} aria-hidden="true">$</span>
                    <input
                      id="amount" className={`${s.amount} num`} inputMode="decimal" autoComplete="off"
                      value={amountText} onChange={e => onType(e.target.value)} disabled={phase !== 'pick' || value === 0n}
                      aria-describedby="amount-hint" aria-invalid={over || undefined}
                    />
                  </div>
                  <input
                    type="range" className={s.range} min={0} max={Math.max(1, limitCents)} step={1}
                    value={Math.min(amountCents, limitCents)} onChange={e => onRange(Number(e.target.value))}
                    disabled={phase !== 'pick' || limit === 0n} aria-label="Amount to borrow" aria-valuetext={usd2(amount)}
                    style={{ '--pct': `${limitCents > 0 ? Math.min(100, (amountCents / limitCents) * 100) : 0}%` } as CSSProperties}
                  />
                  <div className={`${s.rangeLabels} num`}><span>$0</span><span>Limit {priceNano > 0n ? usd2(limit) : '—'}</span></div>
                  <p id="amount-hint" className={s.hint} data-over={over || undefined}>{hint}</p>

                  <dl className={`${k.kv} ${s.terms}`}>
                    <div className={k.kvRow}><dt>Loan-to-value</dt><dd>{(pickBps / 100).toFixed(1)}%<span className={k.kvSub}>Limit {limitBps / 100}%</span></dd></div>
                    <div className={k.kvRow}><dt>Interest</dt><dd>{PARAMS.aprBps / 100}% APR<span className={k.kvSub}>About {usdN(daily, 2)} a day</span></dd></div>
                    <div className={k.kvRow}>
                      <dt>Sale price</dt>
                      <dd>{salePick > 0n ? usd2(salePick / 1000n) : '—'}<span className={k.kvSub}>{salePick > 0n ? `If SPYX falls ${(dropOf(priceNano, salePick) / 100).toFixed(1)}%` : 'Set by the amount'}</span></dd>
                    </div>
                    <div className={k.kvRow}><dt>Your shares</dt><dd>Stay in your wallet<span className={k.kvSub}>Held for the loan</span></dd></div>
                  </dl>

                  {refusal ? <div className={`${k.alert} ${s.alert}`} role="alert"><AlertIcon /><span>{refusal.message}</span></div> : null}
                  {priceDown && anchor && !anchor.ok ? (
                    <div className={`${k.alert} ${s.alert}`} data-tone="warning" role="status"><AlertIcon /><span>Kedge can&apos;t price SPYX right now ({anchor.code}). New loans are paused; repaying still works.</span></div>
                  ) : null}

                  <button
                    type="button" className={`${k.btn} ${k.primary} ${k.block} ${s.cta}`} onClick={() => borrow()}
                    disabled={phase === 'sending' || amount === 0n || noShares || priceDown} data-busy={phase === 'sending' || undefined}
                  >
                    {phase === 'sending' ? 'Checking the rules' : priceDown ? 'Borrowing paused' : `Borrow ${usd2(amount)}`}
                  </button>
                  <p className={s.foot}>{live ? 'A ledger-only loan: Gateway transfers start at $5.' : 'Live prices and rules. Nothing is lent in preview.'}</p>
                </div>
              </motion.div>
            ) : phase === 'repaid' && paid && loan ? (
              <motion.div key="repaid" {...swap}>
                <div className={k.cardHead}>
                  <h2 id="order-title" className={k.cardTitle}>Loan repaid</h2>
                  <span className={k.badge}>Closed</span>
                </div>
                <div className={k.cardBody}>
                  <p className={s.label}>You repaid</p>
                  <p className={s.owe}><Money micro={paid.micro} decimals={6} /></p>
                  <p className={s.oweSub}>{usdN(paid.micro - loan.principalMicro, 6)} of interest for {secsLabel(paid.secs)}.</p>
                  <dl className={`${k.kv} ${s.terms}`}>
                    <div className={k.kvRow}><dt>Shares released</dt><dd className="num">{sharesText(loan.sharesUnits)}<span className={k.kvSub}>Free in your wallet</span></dd></div>
                  </dl>
                  <button type="button" className={`${k.btn} ${k.secondary} ${k.block} ${s.cta}`} onClick={again}>Borrow again</button>
                </div>
              </motion.div>
            ) : loan ? (
              <motion.div key="loan" {...swap}>
                <div className={k.cardHead}>
                  <h2 id="order-title" className={k.cardTitle}>Your loan</h2>
                  <span className={k.badge} data-tone="positive"><span className={k.badgeDot} aria-hidden="true" />Open</span>
                </div>
                <div className={k.cardBody}>
                  <p className={s.label}>You owe</p>
                  <p className={s.owe}><Money micro={debt} decimals={6} /></p>
                  <p className={s.oweSub}>{usd2(loan.principalMicro)} borrowed {secsLabel(secs)} ago. Interest accrues by the second.</p>
                  <div className={s.health}><HealthBar ltvBps={heldBps} limitBps={limitBps} saleBps={PARAMS.liqLtvBps} /></div>
                  <dl className={`${k.kv} ${s.terms}`}>
                    <div className={k.kvRow}><dt>Cash received</dt><dd><Counting micro={loan.principalMicro} play={justHeld} /><span className={k.kvSub}>{live ? 'Ledger entry' : 'Preview'}</span></dd></div>
                    <div className={k.kvRow}><dt>Interest so far</dt><dd className="num">{usdN(interest, 6)}</dd></div>
                    <div className={k.kvRow}><dt>Collateral</dt><dd className="num">{sharesText(loan.sharesUnits)}<span className={k.kvSub}>{priceNano > 0n ? usd2(loanValue) : '—'}</span></dd></div>
                    <div className={k.kvRow}>
                      <dt>Sale price</dt>
                      <dd>{saleHeld > 0n ? usd2(saleHeld / 1000n) : '—'}<span className={k.kvSub}>{saleHeld > 0n && priceNano > 0n ? `If SPYX falls ${(dropOf(priceNano, saleHeld) / 100).toFixed(1)}%` : ''}</span></dd>
                    </div>
                  </dl>
                  {refusal ? <div className={`${k.alert} ${s.alert}`} role="alert"><AlertIcon /><span>{refusal.message}</span></div> : null}
                  <button type="button" className={`${k.btn} ${k.primary} ${k.block} ${s.cta}`} onClick={repay} disabled={phase === 'repaying'} data-busy={phase === 'repaying' || undefined}>
                    {phase === 'repaying' ? 'Repaying' : `Repay ${usdN(debt, 6)}`}
                  </button>
                  {live && loan.id ? <Link className={`${k.btn} ${k.ghost} ${k.block}`} href={`/loan/${loan.id}`}>View loan details</Link> : null}
                  <p className={s.foot}>{live ? 'Your shares never leave your wallet.' : 'Preview: nothing was lent.'}</p>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
          <p className="sr-only" aria-live="polite">{endState}</p>
        </section>
      </div>
    </main>
  );
}
