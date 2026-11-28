import { isOperator } from '@/lib/engine/auth';
import { drillLoan } from '@/lib/engine/drill';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST { loanId, confirm: "SELL" } with x-kedge-operator. Sells REAL shares from the live borrower's wallet through the production
 * liquidation path. Two keys on purpose: the operator secret and an explicit confirm word.
 */
export async function POST(req: Request) {
  if (!isOperator(req)) return Response.json({ error: 'Not allowed.' }, { status: 401 });
  let b: any;
  try { b = await req.json(); } catch { return Response.json({ error: 'Send JSON.' }, { status: 400 }); }
  if (typeof b?.loanId !== 'string' || !/^[0-9a-f-]{36}$/.test(b.loanId)) return Response.json({ error: 'loanId is required.' }, { status: 400 });
  if (b.confirm !== 'SELL') return Response.json({ error: 'This sells real shares. Send confirm: "SELL" to proceed.' }, { status: 400 });
  const r = await drillLoan(b.loanId);
  return Response.json(JSON.parse(JSON.stringify(r, (_, v) => (typeof v === 'bigint' ? v.toString() : v))), { status: r.ok ? 200 : 409 });
}
