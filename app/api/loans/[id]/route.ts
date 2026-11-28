import { eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { loanView } from '@/lib/loans/view';
import { currentAnchor } from '@/lib/price/service';

export const dynamic = 'force-dynamic';

/** The loan with its debt computed at this second, plus its ledger rows. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: 'Not found.' }, { status: 404 });
  const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, id)).limit(1);
  if (!l) return Response.json({ error: 'Not found.' }, { status: 404 });
  const rows = await db().select().from(schema.ledger).where(eq(schema.ledger.loanId, id));
  const view = await currentAnchor();
  const anchorNano = view.anchor.ok ? view.anchor.priceNano : l.anchorNanoAtOpen ?? 0n;
  return Response.json({
    loan: loanView(l, anchorNano, view.marketState, new Date()),
    anchorOk: view.anchor.ok,
    marketState: view.marketState,
    ledger: rows.map(r => ({ kind: r.kind, ledgerOnly: r.ledgerOnly, status: r.status, amountMicro: r.amountMicro?.toString() ?? null, qty: r.qty, createdAt: r.createdAt })),
  });
}
