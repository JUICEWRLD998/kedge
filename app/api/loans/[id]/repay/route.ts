import { repayLoan } from '@/lib/loans/service';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { mayActFor } from '@/lib/pilot/session';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: 'Not found.' }, { status: 404 });
  const [loan] = await db().select({ borrowerId: schema.loans.borrowerId }).from(schema.loans).where(eq(schema.loans.id, id)).limit(1);
  if (!loan) return Response.json({ error: 'Not found.' }, { status: 404 });
  if (!mayActFor(req, loan.borrowerId)) return Response.json({ ok: false, message: 'Only the loan’s owner can repay it.' }, { status: 401 });
  const r = await repayLoan(id);
  if (!r.ok) return Response.json({ ok: false, message: r.message }, { status: 409 });
  return Response.json({ ok: true, paidMicro: r.paidMicro.toString() });
}
