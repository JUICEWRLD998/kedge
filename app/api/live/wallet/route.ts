import { eq, sql } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { createUser, solanaAddress } from '@/lib/gateway/users';
import { getBalances } from '@/lib/gateway/balances';
import { getCatalogAsset } from '@/lib/credit/catalog';
import { maxLtvBps, valueMicro } from '@/lib/credit/ltv';
import { parseUnits } from '@/lib/credit/money';
import { sharedAnchorFor } from '@/lib/price/service';
import { liveBorrowerIdFrom, setLiveCookieHeader, clearLiveCookieHeader } from '@/lib/session/live';
import { hashIp } from '@/lib/paper/service';

export const dynamic = 'force-dynamic';
const ip = (req: Request) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
const WALLETS_PER_IP_PER_DAY = 5;

/** GET: Load the visitor's real non-custodial True Markets Gateway wallet and live Solana balances. */
export async function GET(req: Request) {
  const borrowerId = liveBorrowerIdFrom(req);
  if (!borrowerId) return Response.json({ connected: false }, { status: 404 });

  const [b] = await db().select().from(schema.borrowers).where(eq(schema.borrowers.id, borrowerId)).limit(1);
  if (!b) return Response.json({ connected: false }, { status: 404 });

  let rawBalances: Awaited<ReturnType<typeof getBalances>> = [];
  let balanceError: string | null = null;
  try {
    rawBalances = await getBalances(b.tmUserId);
  } catch (e: any) {
    balanceError = String(e?.message ?? 'Could not read Gateway balances.');
  }

  const usdcRow = rawBalances.find(x => x.symbol.toUpperCase() === 'USDC');
  const usdcAvailable = usdcRow?.available ?? '0';

  const stockRows = rawBalances.filter(x => x.symbol.toUpperCase() !== 'USDC' && Number(x.total) > 0);
  const holdings = await Promise.all(stockRows.map(async row => {
    const sym = row.symbol.toUpperCase();
    const cat = getCatalogAsset(sym);
    const dec = row.decimals ?? cat?.decimals ?? 8;
    const units = parseUnits(row.available, dec);
    let priceNano: string | null = null;
    let valueMicroStr = '0';
    let borrowPowerMicroStr = '0';
    let maxLtvNowBps = 0;

    if (cat) {
      try {
        const av = await sharedAnchorFor(sym);
        if (av.anchor.ok) {
          priceNano = av.anchor.priceNano.toString();
          const val = valueMicro(units, av.anchor.priceNano, dec);
          valueMicroStr = val.toString();
          maxLtvNowBps = maxLtvBps(av.marketState, cat.risk);
          borrowPowerMicroStr = ((val * BigInt(maxLtvNowBps)) / 10_000n).toString();
        }
      } catch { /* show balance without anchor if price source momentarily fails */ }
    }

    return {
      symbol: sym,
      name: cat?.name ?? sym,
      tierLabel: cat?.tierLabel ?? 'Buy & Hold Only',
      creditEligible: Boolean(cat && maxLtvNowBps > 0),
      available: row.available,
      total: row.total,
      decimals: dec,
      priceNano,
      valueMicro: valueMicroStr,
      maxLtvBps: maxLtvNowBps,
      borrowPowerMicro: borrowPowerMicroStr,
    };
  }));

  return Response.json({
    connected: true,
    wallet: {
      id: b.id,
      tmUserId: b.tmUserId,
      solanaAddress: b.solanaAddress,
      signerPublicKey: b.signerPublicKey,
      signerKind: b.signerKind,
      liveAllowed: b.liveAllowed,
      createdAt: b.createdAt.toISOString(),
    },
    usdcAvailable,
    holdings,
    balances: rawBalances,
    balanceError,
  });
}

/** POST { signerPublicKey }: Register a real non-custodial True Markets Gateway user & Solana wallet for this browser key. */
export async function POST(req: Request) {
  let body: any;
  try { body = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }

  const pub = String(body?.signerPublicKey ?? '').trim().toLowerCase();
  if (!/^0[23][0-9a-f]{64}$/.test(pub)) {
    return Response.json({ ok: false, message: 'Invalid compressed P-256 public key (expected 66 hex chars starting with 02 or 03).' }, { status: 400 });
  }

  // If this exact browser public key is already registered in our DB, reconnect cleanly without consuming a new Gateway user slot!
  const [existing] = await db().select().from(schema.borrowers).where(eq(schema.borrowers.signerPublicKey, pub)).limit(1);
  if (existing) {
    return new Response(JSON.stringify({
      ok: true,
      reconnected: true,
      tmUserId: existing.tmUserId,
      solanaAddress: existing.solanaAddress,
    }), {
      headers: { 'content-type': 'application/json', 'set-cookie': setLiveCookieHeader(req, existing.id) },
    });
  }

  // Rate limit new Gateway wallet creation per IP per day
  const day = new Date().toISOString().slice(0, 10);
  const ipKey = 'live-wallet:' + hashIp(ip(req));
  const [rl] = await db().insert(schema.previewWallets).values({ ipHash: ipKey, day, count: 1 })
    .onConflictDoUpdate({
      target: [schema.previewWallets.ipHash, schema.previewWallets.day],
      set: { count: sql`${schema.previewWallets.count} + 1` },
    }).returning();
  if (rl.count > WALLETS_PER_IP_PER_DAY) {
    return Response.json({ ok: false, message: 'Daily wallet creation limit reached for this network. Try again tomorrow.' }, { status: 429 });
  }

  try {
    const externalRefId = `kedge-${pub.slice(0, 20)}`;
    const user = await createUser({ externalRefId, signerPublicKey: pub });
    const sol = solanaAddress(user);
    if (!sol) {
      return Response.json({ ok: false, message: 'Gateway user created without a Solana wallet address.' }, { status: 502 });
    }

    const [inserted] = await db().insert(schema.borrowers).values({
      tmUserId: user.user_id,
      solanaAddress: sol,
      signerPublicKey: pub,
      signerKind: 'device_key',
      liveAllowed: false,
    }).onConflictDoUpdate({
      target: schema.borrowers.tmUserId,
      set: { solanaAddress: sol, signerPublicKey: pub },
    }).returning();

    return new Response(JSON.stringify({
      ok: true,
      reconnected: false,
      tmUserId: inserted.tmUserId,
      solanaAddress: inserted.solanaAddress,
    }), {
      headers: { 'content-type': 'application/json', 'set-cookie': setLiveCookieHeader(req, inserted.id) },
    });
  } catch (e: any) {
    return Response.json({
      ok: false,
      message: String(e?.message ?? 'Could not create True Markets Gateway wallet.'),
    }, { status: 502 });
  }
}

/** DELETE: Disconnect the live wallet session cookie (private key stays safely in the browser unless cleared). */
export async function DELETE(req: Request) {
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'content-type': 'application/json', 'set-cookie': clearLiveCookieHeader(req) },
  });
}
