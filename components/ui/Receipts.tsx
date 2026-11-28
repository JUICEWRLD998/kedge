import { KIND, usdN, sharesText } from '@/lib/ui/format';
import k from './kit.module.css';
import s from './Receipts.module.css';

export type ReceiptRow = {
  kind: string; ledgerOnly: boolean; amountMicro: string | null; qty: string | null;
  explorerUrl: string | null; at: string | null;
};

const time = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(11, 19) + ' UTC' : '');
const qtyText = (q: string) => (q.includes('.') ? `${q} SPYX` : sharesText(BigInt(q)));

/** One row per ledger event. A real order links to Solscan; a ledger-only row says so; a preview row says Preview. */
export function Receipts({ rows, preview = false }: { rows: ReceiptRow[]; preview?: boolean }) {
  if (!rows.length) return <p className={s.empty}>No activity yet. Rows appear here as the loan moves.</p>;
  return (
    <ol className={s.list}>
      {rows.map((r, i) => (
        <li key={i} className={s.row}>
          <span className={s.kind}>{KIND[r.kind] ?? r.kind}</span>
          <span className={`${s.amount} num`}>{r.amountMicro ? usdN(BigInt(r.amountMicro), 6) : r.qty ? qtyText(r.qty) : ''}</span>
          <span className={`${s.time} num`}>{time(r.at)}</span>
          <span className={s.proof}>
            {preview
              ? <span className={k.badge}>Preview</span>
              : r.ledgerOnly
                ? <span className={k.badge}>Ledger only</span>
                : r.explorerUrl
                  ? <a className={k.link} href={r.explorerUrl} target="_blank" rel="noreferrer">View on Solscan<span className="sr-only"> (opens in a new tab)</span></a>
                  : <span className={k.badge} data-tone="info">Real order, receipt pending</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
