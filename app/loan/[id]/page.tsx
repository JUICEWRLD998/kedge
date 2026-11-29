import { notFound } from 'next/navigation';
import { asc, eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { sharedAnchor as currentAnchor } from '@/lib/price/service';
import { anchorJson } from '@/lib/price/json';
import { isOperatorSession, pilotSession } from '@/lib/home/data';
import { LoanScreen, type LoanJson } from '@/components/loan/LoanScreen';

export const dynamic = 'force-dynamic';

export default async function LoanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, id)).limit(1);
  if (!l) notFound();
  const rows = await db().select().from(schema.ledger).where(eq(schema.ledger.loanId, id)).orderBy(asc(schema.ledger.createdAt));
  let anchor = null;
  try { anchor = anchorJson(await currentAnchor()); } catch { anchor = null; }
  const loan: LoanJson = {
    id: l.id, mode: l.mode, status: l.status, sharesUnits: l.sharesUnits.toString(), principalMicro: l.principalMicro.toString(),
    aprBps: l.aprBps, anchorNanoAtOpen: l.anchorNanoAtOpen?.toString() ?? null, marketStateAtOpen: l.marketStateAtOpen ?? null,
    openedAt: l.openedAt?.toISOString() ?? null, closedAt: l.closedAt?.toISOString() ?? null,
    ledger: rows.map(r => ({ kind: r.kind, ledgerOnly: r.ledgerOnly, amountMicro: r.amountMicro?.toString() ?? null, qty: r.qty, explorerUrl: r.explorerUrl, at: r.createdAt?.toISOString() ?? null })),
  };
  const owner = (await isOperatorSession()) || (await pilotSession()) === l.borrowerId;
  return <LoanScreen loan={loan} anchor={anchor} operator={owner} />;
}
