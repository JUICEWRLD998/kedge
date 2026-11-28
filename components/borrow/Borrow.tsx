'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { DraftGauge, type GaugeTone } from '@/components/gauge/DraftGauge';
import { PARAMS } from '@/lib/credit/params';
import { valueMicro as valueOf, maxBorrowMicro, maxLtvBps } from '@/lib/credit/ltv';
import { debtMicro, interestMicro } from '@/lib/credit/interest';
import { formatUnits, formatUsd, formatUsdFloor, parseUsdc } from '@/lib/credit/money';
import type { AnchorJson } from '@/lib/price/json';
import type { HomeData } from '@/lib/home/data';
import { dur, ease } from '@/lib/motion';
import s from './Borrow.module.css';

const DEC = 8;
/** The preview's starting holding: $1,900 of S&P 500, Vanguard's median hardship withdrawal (PICK.md, E30). */
const PREVIEW_HOLDING_USD = '1900';

type Loan = { id: string | null; principalMicro: bigint; sharesUnits: bigint; openedAt: number };
type Phase = 'pick' | 'sending' | 'held' | 'repaying' | 'repaid';
type Refusal = { code: string; message: string };

const commas = (w: string) => w.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const usd2 = (micro: bigint) => { const t = formatUsdFloor(micro).slice(1); const [w, f] = t.split('.'); return `$${commas(w)}.${f}`; };
const usdN = (micro: bigint, d: number) => {
  const neg = micro < 0n; const m = neg ? -micro : micro;
  const whole = m / 1_000_000n; const frac = (m % 1_000_000n).toString().padStart(6, '0').slice(0, d);
  return `${neg ? '-' : ''}$${commas(whole.toString())}${d ? '.' + frac : ''}`;
};
const sharesText = (u: bigint) => {
  const [w, f = ''] = formatUnits(u, DEC).split('.');
  return `${w}.${(f + '0000').slice(0, Math.max(4, f.length > 4 && w === '0' ? 8 : 4))} SPYX`;
};
const secsLabel = (n: number) => (n < 60 ? `${n} s` : n < 3600 ? `${Math.floor(n / 60)} min ${n % 60} s` : `${Math.floor(n / 3600)} h ${Math.floor((n % 3600) / 60)} min`);
const clean = (t: string) => t.replace(/[$,\s]/g, '');
// Rounded UP, so the stated dollars are never shown as a cent less.
const sharesFor = (usdMicro: bigint, priceNano: bigint) => (priceNano > 0n ? (usdMicro * 10n ** BigInt(DEC + 3) + priceNano - 1n) / priceNano : 0n);

/** Money that counts toward its new value instead of swapping (motion-system: number change). */
function Counting({ micro, decimals = 2, play }: { micro: bigint; decimals?: number; play: boolean }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(play && !reduce ? 0 : Number(micro));
  const text = useTransform(mv, v => usdN(BigInt(Math.round(v)), decimals));
  useEffect(() => {
    if (reduce) { mv.set(Number(micro)); return; }
    const c = animate(mv, Number(micro), { duration: 0.6, ease: ease.out, delay: play ? 0.45 : 0 });
    return () => c.stop();
  }, [micro, mv, play, reduce]);
  return <motion.span className="num">{text}</motion.span>;
}

export function Borrow({ data }: { data: HomeData }) {
  const live = data.mode === 'live';
  const reduce = useReducedMotion();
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
  // Until the visitor moves it, the waterline sits on today's limit: the first thing they see is how much they can take.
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
  const [shake, setShake] = useState(0);
  const [paid, setPaid] = useState<{ micro: bigint; secs: number } | null>(null);

  const setFromBps = useCallback((bps: number) => {
    touched.current = true;
    setRefusal(null);
    let a = value > 0n ? (value * BigInt(bps)) / 10_000n : 0n;
    if (Math.abs(bps - limitBps) <= 60) a = limit; // the waterline catches on today's limit mark
    a = (a / 10_000n) * 10_000n; // whole cents
    setAmount(a);
    setAmountText(usd2(a).slice(1));
  }, [value, limit, limitBps]);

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
      touched.current = false; // a new holding puts the waterline back on the limit
      setRefusal(null);
    } catch { /* ignore until it parses */ }
  };

  const secs = loan ? Math.max(0, Math.floor((now - loan.openedAt) / 1000)) : 0;
  const debt = loan ? debtMicro(loan.principalMicro, secs) : 0n;
  const interest = loan ? interestMicro(loan.principalMicro, secs, PARAMS.aprBps) : 0n;
  const loanValue = loan && priceNano > 0n ? valueOf(loan.sharesUnits, priceNano, DEC) : value;
  const held = phase === 'held' || phase === 'repaying';
  const shownBps = phase === 'pick' || phase === 'sending'
    ? (value > 0n ? Number((amount * 10_000n) / value) : 0)
    : phase === 'repaid' ? 0 : (loanValue > 0n ? Number((debt * 10_000n) / loanValue) : 0);
  const over = phase === 'pick' && amount > limit;
  const tone: GaugeTone = over ? 'watch' : 'water';
  const daily = (amount * BigInt(PARAMS.aprBps)) / 10_000n / 365n;

  // The share price at which the loan reaches the sale line: debt = 70% of shares x price.
  const salePriceNano = loan && loan.sharesUnits > 0n ? (debt * 10n ** BigInt(DEC + 3) * 10_000n) / (loan.sharesUnits * BigInt(PARAMS.liqLtvBps)) : 0n;
  const dropBps = priceNano > 0n && salePriceNano > 0n ? Number(((priceNano - salePriceNano) * 10_000n) / priceNano) : 0;

  const borrow = async () => {
    if (phase !== 'pick') return;
    setRefusal(null);
    setPhase('sending');
    try {
      const principal = formatUsd(amount, 2).slice(1);
      const r = live
        ? await fetch('/api/loans', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ borrowerId: data.borrowerId, mode: 'live', principal }) })
        : await fetch('/api/preview/borrow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shares: formatUnits(shares, DEC), principal }) });
      const j = await r.json();
      if (!r.ok || !j.ok) {
        setRefusal({ code: j.code ?? 'Error', message: j.message ?? j.error ?? 'Kedge could not open this loan.' });
        setShake(k => k + 1);
        setPhase('pick');
        return;
      }
      setLoan({ id: live ? j.loanId : null, principalMicro: amount, sharesUnits: shares, openedAt: Date.now() });
      setJustHeld(true);
      setPhase('held');
    } catch {
      setRefusal({ code: 'Network', message: 'Kedge did not answer. Check your connection and press Borrow again.' });
      setShake(k => k + 1);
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
    setAmount(limit); setAmountText(usd2(limit).slice(1));
    setPhase('pick');
  };

  const modeChip = live ? 'Live: builder wallet, ledger-only loan' : 'Preview: live prices, nothing lent';
  const cashChip = live ? 'Ledger only. Transfers need $5' : 'Preview';
  const noShares = live && shares === 0n && !loan;
  const gaugeValue = held && loan ? loanValue : value;

  const endState = useMemo(() => {
    if (phase === 'held' && loan) return `You borrowed ${usd2(loan.principalMicro)}. Your ${sharesText(loan.sharesUnits)} stay in your wallet, held. Repay any time.`;
    if (phase === 'repaid' && paid && loan) return `Repaid ${usdN(paid.micro, 6)}. Your ${sharesText(loan.sharesUnits)} are released.`;
    return '';
  }, [phase, loan, paid]);

  return (
    <main className={s.page} data-phase={phase}>
      <section className={s.intro}>
        <p className={s.chip} data-mode={data.mode}>{modeChip}</p>
        <h1 className={s.title}>Borrow against your S&amp;P 500 shares without selling them.</h1>
        {data.error ? <p className={s.error} role="alert">{data.error}</p> : null}
      </section>

      {!live && phase === 'pick' ? (
        <section className={s.holdingArea}>
          <label className={s.holding}>
            <span className={s.holdingLabel}>Try your own number: the SPYX you hold, in dollars</span>
            <span className={s.holdingField}>
              <span aria-hidden="true">$</span>
              <input inputMode="decimal" value={holdingText} onChange={e => onHolding(e.target.value)} aria-label="Dollar value of SPYX you hold" className="num" />
            </span>
          </label>
        </section>
      ) : null}

      <section className={s.gaugeArea} aria-label="Your shares and your loan">
        <DraftGauge
          valueMicro={gaugeValue}
          levelBps={Math.min(shownBps, 6900)}
          marketState={state}
          tone={tone}
          held={held}
          interactive={phase === 'pick' && value > 0n}
          onLevel={bps => setFromBps(bps)}
          shakeKey={shake}
          valueText={priceNano > 0n ? usd2(gaugeValue) : 'No price yet'}
          sharesText={sharesText(held && loan ? loan.sharesUnits : shares)}
          levelLabel={`${usd2(amount)}, ${(shownBps / 100).toFixed(1)}% of your shares`}
        />
      </section>

      <section className={s.panel}>
        <AnimatePresence mode="popLayout" initial={false}>
          {phase === 'pick' || phase === 'sending' ? (
            <motion.div key="pick" className={s.block} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: dur.fast, ease: ease.out } }} transition={{ duration: dur.base, ease: ease.out }}>
              <label className={s.amountLabel} htmlFor="amount">You borrow</label>
              <div className={s.amountRow} data-over={over || undefined}>
                <span className={s.dollar} aria-hidden="true">$</span>
                <input
                  id="amount" className={`${s.amount} num`} inputMode="decimal" autoComplete="off"
                  value={amountText} onChange={e => onType(e.target.value)} disabled={phase !== 'pick' || value === 0n}
                  aria-describedby="limit"
                />
              </div>
              <p id="limit" className={s.limit} data-over={over || undefined}>
                {noShares
                  ? 'This wallet holds no unpledged SPYX. Buy some in your Gateway app first.'
                  : priceNano === 0n
                    ? 'Waiting for a price.'
                    : over
                      ? `That is over ${state === 'closed' ? "this weekend's" : "today's"} limit of ${usd2(limit)}.`
                      : `Up to ${usd2(limit)} ${state === 'closed' ? 'this weekend' : 'today'}. NYSE is ${state}, so the limit is ${limitBps / 100}% of your shares.`}
              </p>
              <p className={s.cost}>9% a year, charged by the second. {amount > 0n ? `About ${usdN(daily, 2)} a day on ${usd2(amount)}.` : ''}</p>
              {anchor && anchor.ok ? (
                <p className={s.priceNow}>
                  SPYX is priced at <b className="num">{usdN(priceNano / 1000n, 2)}</b> from the S&amp;P 500 perp, <span className="num">updated {ageNow ?? 0} s ago</span>.
                </p>
              ) : null}
            </motion.div>
          ) : (
            <motion.div key="loan" className={s.block} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: dur.fast, ease: ease.out } }} transition={{ duration: dur.base, ease: ease.out, delay: justHeld && !reduce ? 0.16 : 0 }}>
              {phase === 'repaid' && paid && loan ? (
                <>
                  <p className={s.amountLabel}>You repaid</p>
                  <p className={`${s.owe} num`}>{usdN(paid.micro, 6)}</p>
                  <p className={s.limit}>{usdN(paid.micro - loan.principalMicro, 6)} of interest for {secsLabel(paid.secs)}. Your {sharesText(loan.sharesUnits)} are released.</p>
                </>
              ) : loan ? (
                <>
                  <p className={s.amountLabel}>You owe</p>
                  <p className={`${s.owe} num`}>{usdN(debt, 6)}</p>
                  <p className={s.limit}>{usd2(loan.principalMicro)} borrowed, plus {usdN(interest, 6)} of interest after {secsLabel(secs)} at 9% a year.</p>
                  <div className={s.cash}>
                    <span className={s.cashLabel}>Cash in your wallet</span>
                    <span className={s.cashValue}><Counting micro={loan.principalMicro} play={justHeld} /></span>
                    <span className={s.cashChip}>{cashChip}</span>
                  </div>
                  <p className={s.health}>
                    <span className={s.healthWord}>Safe.</span>{' '}
                    {salePriceNano > 0n ? `Kedge sells only if SPYX falls ${(dropBps / 100).toFixed(1)}%, to ${usd2(salePriceNano / 1000n)} a share.` : 'Kedge sells only at the sale line.'}
                  </p>
                </>
              ) : null}
            </motion.div>
          )}
        </AnimatePresence>

        <motion.div className={s.action} layout="position" transition={{ duration: dur.base, ease: ease.inOut }}>
          {phase === 'pick' || phase === 'sending' ? (
            <button className={s.primary} onClick={borrow} disabled={phase === 'sending' || amount === 0n || noShares} data-busy={phase === 'sending' || undefined}>
              {phase === 'sending' ? 'Checking the rules' : `Borrow ${usd2(amount)}`}
            </button>
          ) : phase === 'repaid' ? (
            <button className={s.secondary} onClick={again}>Borrow again</button>
          ) : (
            <button className={s.primary} onClick={repay} disabled={phase === 'repaying'} data-busy={phase === 'repaying' || undefined}>
              {phase === 'repaying' ? 'Repaying' : `Repay ${usdN(debt, 6)}`}
            </button>
          )}
          <div className={s.refusalSlot}>
            <AnimatePresence initial={false}>
              {refusal ? (
                <motion.p key={refusal.message} className={s.refusal} role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: dur.fast, ease: ease.out } }} transition={{ duration: dur.base, ease: ease.out }}>
                  {refusal.message}
                </motion.p>
              ) : null}
            </AnimatePresence>
          </div>
          <p className={s.note}>
            {live
              ? 'Your shares never leave your wallet. The loan is a ledger entry; a sale at the sale line is a real order.'
              : 'Nothing is lent in preview. The price, the limits and every refusal are the live ones.'}
          </p>
          {live && loan?.id ? <Link className={s.loanLink} href={`/loan/${loan.id}`}>Open this loan</Link> : null}
        </motion.div>
        <p className="sr-only" aria-live="polite">{endState}</p>

        <footer className={s.price}>
          {anchor && anchor.ok ? (
            <>
              {phase === 'pick' || phase === 'sending' ? null : (
                <p>
                  Priced at <b className="num">{usdN(priceNano / 1000n, 2)}</b> a share from the S&amp;P 500 perp, <span className="num">updated {ageNow ?? 0} s ago</span>.
                </p>
              )}
              <p className={s.priceMuted}>
                {state === 'closed' ? 'NYSE is closed, so pool prices are not used: their last trade can be hours old.' : 'NYSE is open: the price is the median of the perp and fresh issuer prices.'}
              </p>
            </>
          ) : (
            <p className={s.priceDown}>{anchor && !anchor.ok ? `Can't price SPYX right now (${anchor.code}). New loans are paused. Repaying still works.` : 'Price feed unreachable. New loans are paused.'}</p>
          )}
        </footer>
      </section>
    </main>
  );
}
