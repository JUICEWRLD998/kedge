import { repayLoan } from '@/lib/loans/service';

export const dynamic = 'force-dynamic';

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: 'Not found.' }, { status: 404 });
  const r = await repayLoan(id);
  if (!r.ok) return Response.json({ ok: false, message: r.message }, { status: 409 });
  return Response.json({ ok: true, paidMicro: r.paidMicro.toString() });
}
