import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Receipts } from '@/components/ui/Receipts';
import { usd2, usdN, sharesText, secsLabel } from '@/lib/ui/format';
import d from '@/components/ui/Doc.module.css';
import r from './Run.module.css';

// A frozen run: read from evidence/*.json at build time. It imports no gateway and no database code, so it renders
// with True Markets unreachable. That is the point of a recorded run.
export const dynamic = 'force-static';
export const dynamicParams = false;
export const metadata: Metadata = { title: 'Recorded run: Kedge' };

const DIR = path.join(process.cwd(), 'evidence');
export function generateStaticParams() {
  return readdirSync(DIR).filter(f => /^run-[a-z0-9-]+\.json$/.test(f)).map(f => ({ id: f.replace(/\.json$/, '') }));
}

type Row = { kind: string; ledgerOnly: boolean; status: string; qty: string | null; amountMicro: string | null; txHash: string | null; explorerUrl: string | null; at: string };
type Loan = { label: string; id: string; mode: string; status: string; sharesUnits: string; sharesDecimals: number; principalMicro: string; aprBps: number;
  anchorNanoAtOpen: string | null; marketStateAtOpen: string | null; openedAt: string | null; closedAt: string | null; secondsOpen: number; interestMicro: string; ledger: Row[] };
type Run = { name: string; recordedAt: string; honesty: string[];
  sale: { id: string; qty?: string; executedVwap: string; fee: string; anchorAtSale?: string; explorer: string } | null; loans: Loan[] };

const amt = (rows: Row[], kind: string) => {
  const x = rows.find(y => y.kind === kind);
  return x?.amountMicro ? BigInt(x.amountMicro) : null;
};

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^run-[a-z0-9-]+$/.test(id)) notFound();
  let run: Run;
  try { run = JSON.parse(readFileSync(path.join(DIR, `${id}.json`), 'utf8')); } catch { notFound(); }
  const day = new Date(run.recordedAt).toUTCString().slice(0, 16);

  return (
    <main className={d.page}>
      <aside className={d.aside} aria-label="What this page is">
        <p className={r.stamp}>
          <span className={r.stampWord}>Recorded</span>
          <span className={`${r.stampDate} num`}>{day}</span>
        </p>
        <p className={d.asideNote}>
          This page is read from a file in the repo, <code>evidence/{id}.json</code>. It loads no live code, so it still works if True Markets is unreachable.
        </p>
      </aside>

      <article className={d.main}>
        <p className={d.chip}>A recorded run on mainnet</p>
        <h1 className={d.h1}>Two loans on the builder&apos;s wallet, start to finish</h1>
        <ul className={r.honesty}>{run.honesty.map(h => <li key={h}>{h}</li>)}</ul>

        {run.loans.map((l, i) => {
          const drill = l.mode === 'drill' || l.status === 'liquidated';
          const principal = BigInt(l.principalMicro);
          const toBook = amt(l.ledger, 'proceeds_to_book');
          const surplus = amt(l.ledger, 'surplus_to_borrower');
          return (
            <section key={l.id} className={d.section}>
              <h2 className={d.h2}>
                {i + 1}. {drill ? 'A loan pushed past the sale line, and the real sale that repaid it' : 'A loan borrowed and repaid'}
              </h2>
              <p className={d.p}>
                {sharesText(BigInt(l.sharesUnits), l.sharesDecimals)} pledged. {usd2(principal)} borrowed at {l.aprBps / 100}% a year, open for {secsLabel(l.secondsOpen)},
                interest {usdN(BigInt(l.interestMicro), 6)}. NYSE was {l.marketStateAtOpen ?? 'closed'} when it opened.
                {drill ? ` For the drill the sale line was forced down, so the real sale path would run on a ${usd2(principal)} loan.` : ''}
              </p>
              {drill && run.sale ? (
                <div className={r.sale}>
                  <dl className={r.saleNums}>
                    <div><dt>Sold at</dt><dd className="num">${Number(run.sale.executedVwap).toFixed(2)}</dd></div>
                    {run.sale.anchorAtSale ? <div><dt>Anchor at the sale</dt><dd className="num">${run.sale.anchorAtSale}</dd></div> : null}
                    <div><dt>Paid the debt</dt><dd className="num">{toBook !== null ? usdN(toBook, 6) : '—'}</dd></div>
                    <div><dt>Back to the borrower</dt><dd className="num">{surplus !== null ? usdN(surplus, 6) : '—'}</dd></div>
                  </dl>
                  <a className={d.link} href={run.sale.explorer} target="_blank" rel="noreferrer">The sale on Solscan<span className="sr-only"> (opens in a new tab)</span></a>
                </div>
              ) : null}
              <div className={r.receipts}><Receipts rows={l.ledger.map(x => ({ kind: x.kind, ledgerOnly: x.ledgerOnly, amountMicro: x.amountMicro, qty: x.qty, explorerUrl: x.explorerUrl, at: x.at }))} /></div>
            </section>
          );
        })}

        <section className={d.section}>
          <Link className={d.btn} href="/">Try a loan with live prices</Link>
        </section>
      </article>
    </main>
  );
}
