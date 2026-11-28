'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { DraftGauge } from '@/components/gauge/DraftGauge';
import { Receipts, type ReceiptRow } from '@/components/ui/Receipts';
import { PARAMS } from '@/lib/credit/params';
import { valueMicro as valueOf } from '@/lib/credit/ltv';
import { debtMicro, interestMicro } from '@/lib/credit/interest';
import { usd2, usdN, sharesText, secsLabel } from '@/lib/ui/format';
import type { AnchorJson } from '@/lib/price/json';
import s from '@/components/borrow/Borrow.module.css';
import l from './LoanScreen.module.css';

export type LoanJson = {
  id: string; mode: string; status: string; sharesUnits: string; principalMicro: string; aprBps: number;
  anchorNanoAtOpen: string | null; marketStateAtOpen: string | null; openedAt: string | null; closedAt: string | null;
  ledger: ReceiptRow[];
};

const DEC = 8;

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
  const salePriceNano = shares > 0n ? (debt * 10n ** BigInt(DEC + 3) * 10_000n) / (shares * BigInt(PARAMS.liqLtvBps)) : 0n;
  const dropBps = priceNano > 0n ? Number(((priceNano - salePriceNano) * 10_000n) / priceNano) : 0;

  const sale = loan.ledger.find(r => r.kind === 'liq_sell');
  const toBook = loan.ledger.find(r => r.kind === 'proceeds_to_book');
  const surplus = loan.ledger.find(r => r.kind === 'surplus_to_borrower');
  const repaid = loan.ledger.find(r => r.kind === 'repay');
  const drill = loan.mode === 'drill' || status === 'liquidated';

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

  const chip = drill ? 'Live: builder wallet, real sale' : loan.mode === 'live' ? 'Live: builder wallet, ledger-only loan' : 'Preview';

  return (
    <main className={s.page}>
      <section className={s.intro}>
        <p className={s.chip} data-mode="live">{chip}</p>
        <h1 className={s.title}>
          {open ? 'Your loan, live to the second.' : status === 'liquidated' ? 'Kedge sold the shares to repay this loan.' : status === 'liquidating' ? 'Kedge is selling the shares.' : 'This loan is repaid.'}
        </h1>
      </section>

      <section className={s.gaugeArea} aria-label="Your shares and this loan">
        <DraftGauge
          valueMicro={value}
          levelBps={open ? Math.min(ltvBps, 6900) : 0}
          marketState={state}
          tone="water"
          held={open || status === 'liquidating'}
          interactive={false}
          valueText={value > 0n ? usd2(value) : 'No price yet'}
          sharesText={status === 'liquidated' ? sharesText(shares) + ', sold' : sharesText(shares)}
          levelLabel={`${(ltvBps / 100).toFixed(1)}% of your shares`}
        />
      </section>

      <section className={s.panel}>
        <div className={s.block}>
          {open ? (
            <>
              <p className={s.amountLabel}>You owe</p>
              <p className={`${s.owe} num`}>{usdN(debt, 6)}</p>
              <p className={s.limit}>{usd2(principal)} borrowed, plus {usdN(interest, 6)} of interest after {secsLabel(secs)} at {loan.aprBps / 100}% a year.</p>
              <p className={s.health}>
                <span className={s.healthWord}>{ltvBps >= PARAMS.liqLtvBps ? 'At the sale line.' : ltvBps >= (state === 'closed' ? PARAMS.maxLtvClosedBps : PARAMS.maxLtvOpenBps) ? 'Close to the limit.' : 'Safe.'}</span>{' '}
                Kedge sells only if SPYX falls {(dropBps / 100).toFixed(1)}%, to {usd2(salePriceNano / 1000n)} a share.
              </p>
            </>
          ) : status === 'liquidated' && sale ? (
            <>
              <p className={s.amountLabel}>Sold at the sale line</p>
              <p className={`${s.owe} num`}>{sale.amountMicro ? usdN(BigInt(sale.amountMicro), 6) : sale.qty + ' SPYX'}</p>
              <dl className={l.split}>
                <div><dt>Paid the debt</dt><dd className="num">{toBook?.amountMicro ? usdN(BigInt(toBook.amountMicro), 6) : '—'}</dd></div>
                <div><dt>Back to you</dt><dd className="num">{surplus?.amountMicro ? usdN(BigInt(surplus.amountMicro), 6) : '—'}</dd></div>
                <div><dt>Shortfall</dt><dd className="num">{usdN(toBook?.amountMicro && BigInt(toBook.amountMicro) < debt ? debt - BigInt(toBook.amountMicro) : 0n, 6)}</dd></div>
              </dl>
              {drill ? <p className={s.limit}>A drill: the sale line was forced down so the real sale path would run on mainnet. The sale itself is a real order.</p> : null}
            </>
          ) : (
            <>
              <p className={s.amountLabel}>You repaid</p>
              <p className={`${s.owe} num`}>{usdN(paid ?? (repaid?.amountMicro ? BigInt(repaid.amountMicro) : debt), 6)}</p>
              <p className={s.limit}>{usd2(principal)} borrowed for {secsLabel(secs)} at {loan.aprBps / 100}% a year. Your {sharesText(shares)} are released.</p>
            </>
          )}
        </div>

        {open && !operator ? <p className={s.cost}>Only the builder can repay this live loan. Try your own loan on the Borrow screen.</p> : null}
        {open && operator ? (
          <div className={s.action}>
            <button className={s.primary} onClick={repay} disabled={busy} data-busy={busy || undefined}>{busy ? 'Repaying' : `Repay ${usdN(debt, 6)}`}</button>
            <div className={s.refusalSlot}>{err ? <p className={s.refusal} role="alert">{err}</p> : null}</div>
          </div>
        ) : null}

        <div className={l.receipts}>
          <Receipts rows={loan.ledger} />
          <p className={s.note}>Ledger-only rows are entries in Kedge&apos;s book: Gateway transfers need $5 and this build was funded with $2. The shares never left the wallet.</p>
          <Link className={s.loanLink} href="/">Back to Borrow</Link>
        </div>
      </section>
    </main>
  );
}
