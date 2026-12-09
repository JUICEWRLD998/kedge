import { sql } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { sharedAnchor as currentAnchor } from '@/lib/price/service';
import { maxBorrowMicro, valueMicro } from '@/lib/credit/ltv';
import { SOURCES } from '@/lib/price/sources';
import { hashIp } from '@/lib/paper/service';
import { isSolanaAddress, spyxBalance } from '@/lib/wallet/solana';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const LOOKUPS_PER_IP_PER_DAY = 60;
const ip = (req: Request) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';

/**
 * POST { address }: read the SPYX balance of any Solana address (public RPC, read-only) and say what Kedge would lend against it.
 * Nothing is lent, written or signed, and no keys are asked for. Rate limited per network.
 */
export async function POST(req: Request) {
  let b: any; try { b = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }
  const address = typeof b?.address === 'string' ? b.address.trim() : '';
  if (!isSolanaAddress(address)) return Response.json({ ok: false, message: 'That does not look like a Solana address. Paste the full address, 32 to 44 letters and digits.' }, { status: 400 });
  try {
    const day = new Date().toISOString().slice(0, 10);
    const [row] = await db().insert(schema.previewWallets).values({ ipHash: 'wallet:' + hashIp(ip(req)), day, count: 1 })
      .onConflictDoUpdate({ target: [schema.previewWallets.ipHash, schema.previewWallets.day], set: { count: sql`${schema.previewWallets.count} + 1` } }).returning();
    if (row.count > LOOKUPS_PER_IP_PER_DAY) return Response.json({ ok: false, message: 'That is the limit of wallet lookups for today.' }, { status: 429 });
  } catch { /* the limiter must not block a read-only lookup if the database blips */ }

  const bal = await spyxBalance(address);
  if (!bal.ok) return Response.json({ ok: false, message: bal.message }, { status: 502 });
  const view = await currentAnchor();
  const at = new Date().toISOString();
  if (!view.anchor.ok) return Response.json({ ok: true, at, units: bal.units.toString(), paused: true, marketState: view.marketState });
  const value = valueMicro(bal.units, view.anchor.priceNano, SOURCES.tracker.decimals);
  return Response.json({
    ok: true, at, units: bal.units.toString(), anchorNano: view.anchor.priceNano.toString(), marketState: view.marketState,
    valueMicro: value.toString(), maxMicro: maxBorrowMicro(value, view.marketState).toString(),
  });
}
