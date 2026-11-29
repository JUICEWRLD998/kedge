import { openLoan } from '@/lib/loans/service';
import { isOperator } from '@/lib/engine/auth';
import { parseUsdc, parseUnits } from '@/lib/credit/money';

export const dynamic = 'force-dynamic';

/** POST { borrowerId, mode: 'live'|'drill', principal: "0.40", shares?: "0.00189732" } */
export async function POST(req: Request) {
  // Live and drill loans run on the builder's wallet only. A visitor uses /api/preview/borrow.
  if (!isOperator(req)) return Response.json({ error: 'Live loans need the operator. Try a preview loan instead.' }, { status: 401 });
  let b: any;
  try { b = await req.json(); } catch { return Response.json({ error: 'Send JSON.' }, { status: 400 }); }
  if (typeof b?.borrowerId !== 'string' || (b.mode !== 'live' && b.mode !== 'drill')) return Response.json({ error: 'borrowerId and mode (live or drill) are required.' }, { status: 400 });
  let principalMicro: bigint, sharesUnits: bigint | undefined;
  try {
    principalMicro = parseUsdc(String(b.principal));
    sharesUnits = b.shares === undefined ? undefined : parseUnits(String(b.shares), 8);
  } catch { return Response.json({ error: 'principal and shares must be plain decimal numbers.' }, { status: 400 }); }
  const r = await openLoan({ borrowerId: b.borrowerId, mode: b.mode, principalMicro, sharesUnits });
  if (r.ok) return Response.json({ ok: true, loanId: r.loanId }, { status: 201 });
  return Response.json({ ok: false, code: r.code, message: r.message }, { status: r.code === 'BAD' ? 400 : 422 });
}
