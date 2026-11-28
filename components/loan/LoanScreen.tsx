'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Receipts, type ReceiptRow } from '@/components/ui/Receipts';
import { HealthBar } from '@/components/ui/HealthBar';
import { Money, AlertIcon } from '@/components/ui/Money';
import { PARAMS } from '@/lib/credit/params';
import { valueMicro as valueOf, maxLtvBps } from '@/lib/credit/ltv';
import { debtMicro, interestMicro } from '@/lib/credit/interest';
import { usd2, usdN, sharesText, secsLabel } from '@/lib/ui/format';
import type { AnchorJson } from '@/lib/price/json';
import k from '@/components/ui/kit.module.css';
import s from './LoanScreen.module.css';

export type LoanJson = {
  id: string; mode: string; status: string; sharesUnits: string; principalMicro: string; aprBps: number;
  anchorNanoAtOpen: string | null; marketStateAtOpen: string | null; openedAt: string | null; closedAt: string | null;
  ledger: ReceiptRow[];
};

const DEC = 8;
const STATUS: Record<string, { word: string; tone?: string }> = {
  open: { word: 'Open', tone: 'positive' },
  closed: { word: 'Repaid' },
  liquidating: { word: 'Selling', tone: 'warning' },
  liquidated: { word: 'Sold at the sale line', tone: 'warning' },
};
const day = (iso: string | null) => (iso ? new Date(iso).toUTCString().slice(5, 22) + ' UTC' : '—');

export function LoanScreen({ loan, anchor: first, operator }: { loan: LoanJson; anchor: AnchorJson | null; operator: boolean }) {
  const [anchor, setAnchor] = useState(first);
  const [now, setNow] = useState(() => Date.now());
  const [status, setStatus] = useState(loan.status);
  const [paid, setPaid] = useState<bigint | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const open = status === 'open';
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    const a = setInterval(async () => {
      try { setAnchor(await (await fetch('/api/anchor', { cache: 'no-store' })).json()); } catch { /* keep the last */ }
    }, 5000);
    return () => { clearInterval(t); clearInterval(a); };
  }, [open]);

  const shares = BigInt(loan.sharesUnits);
  const principal = BigInt(loan.principalMicro);
  const priceNano = anchor && anchor.ok ? BigInt(anchor.priceNano) : BigInt(loan.anchorNanoAtOpen ?? '0');
  const state = anchor?.marketState ?? 'closed';
  const openedAt = loan.openedAt ? Date.parse(loan.openedAt) : now;
  const end = loan.closedAt ? Date.parse(loan.closedAt) : now;
  const secs = Math.max(0, Math.floor((end - openedAt) / 1000));
  const debt = debtMicro(principal, secs);
  const interest = interestMicro(principal, secs, loan.aprBps);
  const value = priceNano > 0n ? valueOf(shares, priceNano, DEC) : 0n;
  const ltvBps = value > 0n ? Number((debt * 10_000n) / value) : 0;
  const saleNano = shares > 0n ? (debt * 10n ** BigInt(DEC + 3) * 10_000n) / (shares * BigInt(PARAMS.liqLtvBps)) : 0n;
  const dropBps = priceNano > 0n ? Number(((priceNano - saleNano) * 10_000n) / priceNano) : 0;

  const amt = (kind: string) => { const r = loan.ledger.find(x => x.kind === kind); return r?.amountMicro ? BigInt(r.amountMicro) : null; };
  const sale = loan.ledger.find(r => r.kind === 'liq_sell');
  const toBook = amt('proceeds_to_book');
  const surplus = amt('surplus_to_borrower');
  const repaidRow = amt('repay');
  const liquidated = status === 'liquidated';
  const drill = loan.mode === 'drill' || liquidated;
  const st = STATUS[status] ?? { word: status };

  const repay = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/loans/${loan.id}/repay`, { method: 'POST' });
      const j = await r.json();
      if (!r.ok || !j.ok) { setErr(j.message ?? 'Repayment did not land.'); return; }
      setPaid(BigInt(j.paidMicro)); setStatus('closed');
    } catch { setErr('Kedge did not answer. Your loan is still open; press Repay again.'); }
    finally { setBusy(false); }
  };

  const headline = open ? 'You owe' : liquidated ? 'Sold for' : 'You repaid';
  const headlineMicro = open ? debt : liquidated ? (sale?.amountMicro ? BigInt(sale.amountMicro) : 0n) : (paid ?? repaidRow ?? debt);

  return (
    <main className={s.page}>
      <div className={s.head}>
        <div>
          <p className={s.crumb}><Link href="/">Borrow</Link><span aria-hidden="true">/</span><span>Loan</span></p>
          <h1 className={s.title}>Loan <span className={`${s.id} mono`}>{loan.id.slice(0, 8)}</span></h1>
        </div>
        <div className={s.badges}>
          <span className={k.badge}>{drill ? 'Drill on mainnet' : loan.mode === 'live' ? 'Live: builder wallet' : 'Preview'}</span>
          <span className={k.badge} data-tone={st.tone}><span className={k.badgeDot} aria-hidden="true" />{st.word}</span>
        </div>
      </div>

      <div className={s.grid}>
        <section className={`${k.card} ${s.summary}`} aria-label="Loan summary">
          <div className={s.stats}>
            <div className={s.cell}>
              <p className={k.statLabel}>{headline}</p>
              <p className={s.big}><Money micro={headlineMicro} decimals={6} /></p>
              <p className={k.statSub}>{open ? `${usdN(interest, 6)} of interest after ${secsLabel(secs)}` : `Open for ${secsLabel(secs)}`}</p>
            </div>
            <div className={s.cell}>
              <p className={k.statLabel}>Collateral</p>
              <p className={k.statValue}>{sharesText(shares)}</p>
              <p className={k.statSub}>{liquidated ? 'Sold' : value > 0n ? `${usd2(value)} now` : '—'}</p>
            </div>
            <div className={s.cell}>
              <p className={k.statLabel}>Borrowed</p>
              <p className={k.statValue}>{usd2(principal)}</p>
              <p className={k.statSub}>{loan.aprBps / 100}% APR</p>
            </div>
          </div>
          {open ? (
            <div className={s.healthRow}><HealthBar ltvBps={ltvBps} limitBps={maxLtvBps(state)} saleBps={PARAMS.liqLtvBps} /></div>
          ) : null}
          {liquidated ? (
            <dl className={`${k.kv} ${s.split}`}>
              <div className={k.kvRow}><dt>Paid the debt</dt><dd>{toBook !== null ? usdN(toBook, 6) : '—'}</dd></div>
              <div className={k.kvRow}><dt>Back to you</dt><dd>{surplus !== null ? usdN(surplus, 6) : '—'}</dd></div>
              <div className={k.kvRow}><dt>Shortfall</dt><dd>{usdN(toBook !== null && toBook < debt ? debt - toBook : 0n, 6)}</dd></div>
            </dl>
          ) : null}
        </section>

        <section className={`${k.card} ${s.activity}`} aria-labelledby="activity-title">
          <div className={k.cardHead}><h2 id="activity-title" className={k.cardTitle}>Activity</h2><span className={k.cardMeta}>{loan.ledger.length} events</span></div>
          <div className={k.cardBody}><Receipts rows={loan.ledger} /></div>
          <p className={k.cardFoot}>Ledger-only rows are entries in Kedge&apos;s book: Gateway transfers need $5 and this build was funded with $2. Real orders link to Solscan.</p>
        </section>

        <aside className={`${k.card} ${s.side}`} aria-labelledby="details-title">
          <div className={k.cardHead}><h2 id="details-title" className={k.cardTitle}>Details</h2></div>
          <div className={k.cardBody}>
            <dl className={k.kv}>
              <div className={k.kvRow}><dt>Opened</dt><dd>{day(loan.openedAt)}</dd></div>
              {loan.closedAt ? <div className={k.kvRow}><dt>Closed</dt><dd>{day(loan.closedAt)}</dd></div> : null}
              <div className={k.kvRow}><dt>NYSE at open</dt><dd>{loan.marketStateAtOpen ?? '—'}</dd></div>
              <div className={k.kvRow}><dt>Price at open</dt><dd>{loan.anchorNanoAtOpen ? usd2(BigInt(loan.anchorNanoAtOpen) / 1000n) : '—'}</dd></div>
              {open ? (
                <div className={k.kvRow}><dt>Sale price</dt><dd>{usd2(saleNano / 1000n)}<span className={k.kvSub}>If SPYX falls {(dropBps / 100).toFixed(1)}%</span></dd></div>
              ) : null}
            </dl>
            {drill && liquidated ? <p className={s.note}>A drill: the sale line was forced down so the real sale path would run on mainnet. The sale is a real order.</p> : null}
            {open && operator ? (
              <>
                {err ? <div className={`${k.alert} ${s.alert}`} role="alert"><AlertIcon /><span>{err}</span></div> : null}
                <button type="button" className={`${k.btn} ${k.primary} ${k.block} ${s.cta}`} onClick={repay} disabled={busy} data-busy={busy || undefined}>
                  {busy ? 'Repaying' : `Repay ${usdN(debt, 6)}`}
                </button>
              </>
            ) : null}
            {open && !operator ? <p className={s.note}>Only the builder can repay this live loan. You can try your own loan on Borrow.</p> : null}
            <Link className={`${k.btn} ${k.secondary} ${k.block} ${s.cta}`} href="/">Back to Borrow</Link>
          </div>
        </aside>
      </div>
    </main>
  );
}
