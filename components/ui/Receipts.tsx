import { KIND, usdN, sharesText } from '@/lib/ui/format';
import s from './Receipts.module.css';

export type ReceiptRow = {
  kind: string; ledgerOnly: boolean; amountMicro: string | null; qty: string | null;
  explorerUrl: string | null; at: string | null;
};

const time = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(11, 19) + ' UTC' : '');
const qtyText = (q: string) => (q.includes('.') ? `${q} SPYX` : sharesText(BigInt(q)));

/** One line per ledger event. A real order carries its Solscan link; a ledger-only row says so in words. */
export function Receipts({ rows, title = 'Receipts' }: { rows: ReceiptRow[]; title?: string }) {
  if (!rows.length) return <p className={s.empty}>No receipts yet. They appear here as the loan moves.</p>;
  return (
    <div className={s.wrap}>
      <h3 className={s.title}>{title}</h3>
      <ol className={s.list}>
        {rows.map((r, i) => (
          <li key={i} className={s.row} data-real={!r.ledgerOnly || undefined}>
            <span className={s.kind}>{KIND[r.kind] ?? r.kind}</span>
            <span className={`${s.amount} num`}>{r.amountMicro ? usdN(BigInt(r.amountMicro), 6) : r.qty ? qtyText(r.qty) : ''}</span>
            <span className={s.proof}>
              {r.ledgerOnly
                ? <span className={s.ledger}>Ledger only</span>
                : r.explorerUrl
                  ? <a className={s.real} href={r.explorerUrl} target="_blank" rel="noreferrer">Real order on Solscan<span className="sr-only"> (opens in a new tab)</span></a>
                  : <span className={s.realPending}>Real order, receipt pending</span>}
            </span>
            <span className={`${s.time} num`}>{time(r.at)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
