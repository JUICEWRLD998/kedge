import type { Metadata } from 'next';
import { ArrowUpRight, CircleCheck, FileText } from 'lucide-react';
import run from '@/evidence/run-2026-11-28.json';
import { Panel, PageHead } from '@/components/app/ui';

export const metadata: Metadata = { title: 'Proof' };

type Row = { kind: string; ledgerOnly: boolean; status: string; qty: string | null; amountMicro: string | null; txHash: string | null; explorerUrl: string | null; at: string };
const KIND: Record<string, string> = {
  pledge: 'Shares pledged', disburse: 'Cash borrowed', repay: 'Repaid, interest first', release: 'Shares released',
  liq_sell: 'Shares sold at the sale line', proceeds_to_book: 'Debt paid from the sale', surplus_to_borrower: 'Rest of the sale back to the borrower',
};
const usd = (m: string | null) => (m ? `$${(Number(m) / 1e6).toFixed(6)}` : '');
const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-6)}`;

export default function Proof() {
  const s = run.sale;
  return (
    <div className="max-w-[880px]">
      <PageHead title="Proof" sub={`The same engine on Solana mainnet, recorded ${new Date(run.recordedAt).toUTCString().slice(5, 16)}.`} />

      <Panel className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Real sale of SPYX at the sale line</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tnum">{s.qty} SPYX at ${Number(s.executedVwap).toFixed(2)}</p>
            <p className="mt-1 text-sm text-muted-foreground tnum">Anchor at the sale ${Number(s.anchorAtSale).toFixed(2)} · fee ${s.fee}</p>
          </div>
          <a href={s.explorer} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-subtle">
            View on Solscan<ArrowUpRight className="size-3.5" />
          </a>
        </div>
        <p className="mt-4 rounded-md bg-subtle/60 px-3 py-2 font-mono text-xs text-muted-foreground break-all">{s.tx}</p>
      </Panel>

      {run.loans.map((l: { id: string; label: string; ledger: Row[] }) => (
        <Panel key={l.id} className="mt-4">
          <div className="px-5 pt-4"><h2 className="text-base font-medium">{l.label}</h2></div>
          <ol className="divide-y px-5 pb-1">
            {l.ledger.map((r, i) => (
              <li key={i} className="flex items-start gap-3 py-3">
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-good" />
                <div className="min-w-0 flex-1">
                  <p className="text-base">{KIND[r.kind] ?? r.kind}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{r.ledgerOnly ? 'Ledger entry' : 'On-chain'} · {new Date(r.at).toUTCString().slice(17, 25)} UTC</p>
                </div>
                <div className="shrink-0 text-right text-sm tnum">
                  {usd(r.amountMicro)}
                  {r.explorerUrl && r.txHash && <a href={r.explorerUrl} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center justify-end gap-1 text-xs text-primary hover:underline">{short(r.txHash)}<ArrowUpRight className="size-3" /></a>}
                </div>
              </li>
            ))}
          </ol>
        </Panel>
      ))}

      <Panel className="mt-4 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-base font-medium"><FileText className="size-4 text-muted-foreground" />What is real here</h2>
        <ul className="mt-3 grid gap-2 text-sm leading-relaxed text-muted-foreground">{run.honesty.map(h => <li key={h} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground" />{h}</li>)}</ul>
      </Panel>
    </div>
  );
}
