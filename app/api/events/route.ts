import { desc } from 'drizzle-orm';
import { db, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * The receipt feed: the newest ledger rows, real orders first-class (with tx hash and explorer link), ledger-only rows labelled.
 * True Markets' SSE stream is not reachable with this key (every path returned 404, U6), so this reads our own ledger,
 * which is written from polled order status. Polling is the source of truth.
 */
export async function GET() {
  const rows = await db().select().from(schema.ledger).orderBy(desc(schema.ledger.createdAt)).limit(30);
  return Response.json({
    source: 'ledger',
    events: rows.map(r => ({
      loanId: r.loanId, kind: r.kind, ledgerOnly: r.ledgerOnly, status: r.status, qty: r.qty, amountMicro: r.amountMicro?.toString() ?? null,
      txHash: r.txHash, explorerUrl: r.explorerUrl, at: r.createdAt,
    })),
  });
}
