import { sharedAnchor as currentAnchor } from '@/lib/price/service';
import { checkOrigination } from '@/lib/credit/origination';
import { valueMicro, maxBorrowMicro } from '@/lib/credit/ltv';
import { parseUnits, parseUsdc } from '@/lib/credit/money';
import { SOURCES } from '@/lib/price/sources';

export const dynamic = 'force-dynamic';

/**
 * PREVIEW: the real origination checks against the real anchor, on the visitor's stated shares. Nothing is lent and
 * nothing is written. The book limit does not apply, because a preview borrows from no book.
 * POST { shares: "2.6055", principal: "665.00" }
 */
export async function POST(req: Request) {
  let b: any;
  try { b = await req.json(); } catch { return Response.json({ error: 'Send JSON.' }, { status: 400 }); }
  let shares: bigint, principal: bigint;
  try { shares = parseUnits(String(b?.shares), SOURCES.tracker.decimals); principal = parseUsdc(String(b?.principal)); }
  catch { return Response.json({ error: 'shares and principal must be plain decimal numbers.' }, { status: 400 }); }
  if (shares <= 0n) return Response.json({ error: 'Enter the shares you hold.' }, { status: 400 });

  const view = await currentAnchor();
  const anchorNano = view.anchor.ok ? view.anchor.priceNano : 0n;
  const value = valueMicro(shares, anchorNano, SOURCES.tracker.decimals);
  const check = checkOrigination({ anchor: view.anchor, state: view.marketState, valueMicro: value, principalMicro: principal, live: false, allowlisted: false, bookAvailableMicro: principal });
  const at = new Date().toISOString();
  // An over-limit refusal carries the limit at this price, so the page can offer it when the price moved after it loaded.
  const max = check.ok || !view.anchor.ok ? undefined : maxBorrowMicro(value, view.marketState).toString();
  if (!check.ok) return Response.json({ ok: false, code: check.code, message: check.message, maxMicro: max, at }, { status: 422 });
  return Response.json({ ok: true, at, anchorNano: anchorNano.toString(), marketState: view.marketState, valueMicro: value.toString(), maxMicro: check.maxMicro.toString() });
}
