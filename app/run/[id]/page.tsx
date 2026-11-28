import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { notFound } from 'next/navigation';
import { formatUsd, formatUnits } from '@/lib/credit/money';

// A frozen run: read from evidence/*.json at build time. It imports no gateway and no database code, so it renders
// with True Markets unreachable. That is the point of a recorded run.
export const dynamic = 'force-static';
export const dynamicParams = false;

const DIR = path.join(process.cwd(), 'evidence');
export function generateStaticParams() {
  return readdirSync(DIR).filter(f => /^run-[a-z0-9-]+\.json$/.test(f)).map(f => ({ id: f.replace(/\.json$/, '') }));
}

type Row = { kind: string; ledgerOnly: boolean; status: string; qty: string | null; amountMicro: string | null; txHash: string | null; explorerUrl: string | null; at: string };
type Loan = { label: string; id: string; mode: string; status: string; sharesUnits: string; sharesDecimals: number; principalMicro: string; aprBps: number;
  anchorNanoAtOpen: string | null; marketStateAtOpen: string | null; openedAt: string | null; closedAt: string | null; secondsOpen: number; interestMicro: string; ledger: Row[] };
type Run = { name: string; recordedAt: string; honesty: string[]; sale: { id: string; executedVwap: string; fee: string; explorer: string } | null; loans: Loan[] };

const KIND: Record<string, string> = {
  pledge: 'Shares pledged (lien in wallet)', disburse: 'Cash borrowed', repay: 'Repaid, interest first', release: 'Lien released',
  liq_sell: 'Shares sold by the engine', proceeds_to_book: 'Debt paid from the sale', surplus_to_borrower: 'Surplus to the borrower',
};

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^run-[a-z0-9-]+$/.test(id)) notFound();
  let run: Run;
  try { run = JSON.parse(readFileSync(path.join(DIR, `${id}.json`), 'utf8')); } catch { notFound(); }
  const cell = { padding: '6px 10px', borderBottom: '1px solid #1f2a36', textAlign: 'left' as const };

  return (
    <main style={{ maxWidth: 880, margin: '0 auto', padding: '32px 20px' }}>
      <p style={{ color: '#7d8da1', margin: 0 }}>FROZEN RUN · recorded {run.recordedAt.slice(0, 10)} · read-only</p>
      <h1 style={{ margin: '4px 0 16px' }}>Kedge: two real loans</h1>
      <ul style={{ color: '#aab8c8', lineHeight: 1.6 }}>{run.honesty.map(h => <li key={h}>{h}</li>)}</ul>

      {run.loans.map(l => (
        <section key={l.id} style={{ border: '1px solid #243142', borderRadius: 8, padding: 16, margin: '20px 0' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>{l.label}</h2>
          <p style={{ margin: '0 0 12px', color: '#aab8c8' }}>
            {formatUnits(BigInt(l.sharesUnits), l.sharesDecimals)} SPYX pledged · borrowed {formatUsd(BigInt(l.principalMicro))} at {l.aprBps / 100}% a year ·
            interest {formatUsd(BigInt(l.interestMicro), 6)} after {l.secondsOpen} s · NYSE {l.marketStateAtOpen} when opened · status <b>{l.status}</b>
          </p>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {l.ledger.map((r, i) => (
                <tr key={i}>
                  <td style={cell}>{KIND[r.kind] ?? r.kind}</td>
                  <td style={cell}>{r.amountMicro ? formatUsd(BigInt(r.amountMicro), 6) : r.qty ? `${r.qty} SPYX` : ''}</td>
                  <td style={{ ...cell, color: r.ledgerOnly ? '#7d8da1' : '#5fe0c0' }}>{r.ledgerOnly ? 'LEDGER ONLY' : 'REAL ORDER'}</td>
                  <td style={cell}>{r.explorerUrl ? <a style={{ color: '#5fe0c0' }} href={r.explorerUrl}>Solscan</a> : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      {run.sale && (
        <p style={{ color: '#aab8c8' }}>
          The sale executed at {Number(run.sale.executedVwap).toFixed(2)} a share with a fee of {run.sale.fee} USDC.{' '}
          <a style={{ color: '#5fe0c0' }} href={run.sale.explorer}>Open the transaction</a>
        </p>
      )}
    </main>
  );
}
