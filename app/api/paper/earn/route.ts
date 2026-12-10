import { depositToEarn, withdrawFromEarn, loadAccount, loadPoolMetrics } from '@/lib/paper/service';
import { sharedCatalogAnchors } from '@/lib/price/service';
import { parseUsdc } from '@/lib/credit/money';
import { accountIdFrom } from '@/lib/session/paper';

export const dynamic = 'force-dynamic';
const j = (x: unknown) => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));

export async function GET(req: Request) {
  const id = accountIdFrom(req);
  const anchors = await sharedCatalogAnchors();
  const [pool, acct] = await Promise.all([loadPoolMetrics(anchors), id ? loadAccount(id) : Promise.resolve(null)]);
  return Response.json(j({
    pool,
    position: acct ? { depositedMicro: acct.earnDepositedMicro, cashMicro: acct.account.cashMicro } : null,
  }));
}

/** POST { action: 'deposit' | 'withdraw', amount: "500.00" } */
export async function POST(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  let b: any; try { b = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }
  const action = b?.action === 'withdraw' ? 'withdraw' : b?.action === 'deposit' ? 'deposit' : null;
  if (!action) return Response.json({ ok: false, message: 'Specify action: deposit or withdraw.' }, { status: 400 });
  let amountMicro: bigint;
  try { amountMicro = parseUsdc(String(b?.amount ?? '0')); }
  catch { return Response.json({ ok: false, message: 'Amount must be a plain decimal number.' }, { status: 400 }); }
  const r = action === 'deposit'
    ? await depositToEarn({ accountId: id, amountMicro })
    : await withdrawFromEarn({ accountId: id, amountMicro });
  return r.ok ? Response.json(r) : Response.json({ ok: false, code: r.code, message: r.message }, { status: 422 });
}
