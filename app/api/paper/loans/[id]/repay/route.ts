import { repayLoan } from '@/lib/paper/service';
import { parseUsdc } from '@/lib/credit/money';
import { accountIdFrom } from '@/lib/session/paper';

export const dynamic = 'force-dynamic';

/** POST { amount: "100.00" } or { all: true }. Repaying needs no price, so it works while pricing is paused. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const accountId = accountIdFrom(req);
  if (!accountId) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  const { id } = await ctx.params;
  let b: any; try { b = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }
  let amount = 0n;
  if (!b?.all) { try { amount = parseUsdc(String(b?.amount)); } catch { return Response.json({ ok: false, message: 'amount must be a plain decimal number.' }, { status: 400 }); } }
  const r = await repayLoan({ accountId, loanId: id, amountMicro: amount, all: !!b?.all });
  return r.ok ? Response.json({ ok: true, closed: r.closed }) : Response.json({ ok: false, code: r.code, message: r.message }, { status: 422 });
}
