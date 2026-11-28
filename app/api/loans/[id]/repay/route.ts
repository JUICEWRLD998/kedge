import { repayLoan } from '@/lib/loans/service';
import { isOperator } from '@/lib/engine/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isOperator(req)) return Response.json({ ok: false, message: 'Only the operator can repay a live loan.' }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: 'Not found.' }, { status: 404 });
  const r = await repayLoan(id);
  if (!r.ok) return Response.json({ ok: false, message: r.message }, { status: 409 });
  return Response.json({ ok: true, paidMicro: r.paidMicro.toString() });
}
