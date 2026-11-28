import { createHash } from 'node:crypto';
import { parseUnits } from '@/lib/credit/money';
import { guardOk } from '@/lib/credit/liquidation';
import type { OrderCreate } from '@/lib/gateway/types';

export type Intent = { side: 'buy' | 'sell'; qty: string };
export type Verdict = { ok: true } | { ok: false; reason: string };

/**
 * Run before ANY stamp, in the browser and on the server: sign only what we asked for.
 * 1. a real order that is waiting for a signature, with no quote issues
 * 2. the quantity equals our intent (so a tampered response cannot change the size)
 * 3. every payload's digest equals SHA-256 of its text (so the text we sign is the text we were told about)
 * 4. for a sale with an anchor: the executable price is within the guard (R5)
 */
export function verifyPreparedOrder(intent: Intent, prepared: OrderCreate, anchorNano?: bigint): Verdict {
  if (!prepared.order_id) return { ok: false, reason: 'no order id: the order is unfunded or refused' };
  if (prepared.status !== 'initialized') return { ok: false, reason: `order is ${prepared.status}, not waiting for a signature` };
  if (!prepared.payloads.length) return { ok: false, reason: 'no payloads to sign' };
  const q = prepared.quote;
  if (!q) return { ok: false, reason: 'no quote on the prepared order' };
  if (q.issues.length) return { ok: false, reason: `quote has issues: ${JSON.stringify(q.issues)}` };
  if (parseUnits(q.qty, 12) !== parseUnits(intent.qty, 12)) return { ok: false, reason: `quantity ${q.qty} does not match intent ${intent.qty}` };
  for (const p of prepared.payloads) {
    if (createHash('sha256').update(p.payload, 'utf8').digest('hex') !== p.digest.toLowerCase()) {
      return { ok: false, reason: 'a payload does not match its digest' };
    }
  }
  if (intent.side === 'sell' && anchorNano !== undefined && q.qty_out) {
    // price in nano-USD per share = proceeds / shares (both scaled to 12 decimals before dividing)
    const price = (parseUnits(q.qty_out, 12) * 1_000_000_000n) / parseUnits(q.qty, 12);
    const g = guardOk(price, anchorNano);
    if (!g.ok) return { ok: false, reason: `price is ${Number(g.underBps) / 100}% under the anchor` };
  }
  return { ok: true };
}
