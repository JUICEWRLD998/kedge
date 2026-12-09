import { addLoanCollateral } from '@/lib/paper/service';
import { parseUnits } from '@/lib/credit/money';
import { accountIdFrom } from '@/lib/session/paper';
import { DECIMALS } from '@/lib/paper/engine';

export const dynamic = 'force-dynamic';

/** POST { shares: "0.5" }: pledge more free shares to an open loan. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const accountId = accountIdFrom(req);
  if (!accountId) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  const { id } = await ctx.params;
  let b: any; try { b = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }
  let shares: bigint;
  try { shares = parseUnits(String(b?.shares), DECIMALS); } catch { return Response.json({ ok: false, message: 'shares must be a plain decimal number.' }, { status: 400 }); }
  const r = await addLoanCollateral({ accountId, loanId: id, sharesUnits: shares });
  return r.ok ? Response.json({ ok: true }) : Response.json({ ok: false, code: r.code, message: r.message }, { status: 422 });
}
