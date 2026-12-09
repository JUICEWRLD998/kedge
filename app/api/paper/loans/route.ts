import { openLoan } from '@/lib/paper/service';
import { parseUsdc, parseUnits } from '@/lib/credit/money';
import { accountIdFrom } from '@/lib/session/paper';
import { DECIMALS } from '@/lib/paper/engine';

export const dynamic = 'force-dynamic';

/** POST { principal: "800.00", shares?: "1.5" }: borrow paper USDC against paper SPYX. Without shares, every unpledged share is pledged. */
export async function POST(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  let b: any; try { b = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }
  let principal: bigint, shares: bigint | undefined;
  try { principal = parseUsdc(String(b?.principal)); shares = b?.shares != null ? parseUnits(String(b.shares), DECIMALS) : undefined; }
  catch { return Response.json({ ok: false, message: 'principal and shares must be plain decimal numbers.' }, { status: 400 }); }
  const r = await openLoan({ accountId: id, principalMicro: principal, sharesUnits: shares });
  return r.ok ? Response.json({ ok: true, loanId: r.loanId }) : Response.json({ ok: false, code: r.code, message: r.message }, { status: 422 });
}
