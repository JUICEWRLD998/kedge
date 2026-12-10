import { eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { createRamp } from '@/lib/gateway/ramps';
import { accountIdFrom } from '@/lib/session/paper';
import { liveBorrowerIdFrom } from '@/lib/session/live';

export const dynamic = 'force-dynamic';

/**
 * POST { direction: 'onramp' | 'offramp', provider: 'coinbase' | 'paypal', amount: "100.00" }
 * Uses the visitor's OWN Live Gateway wallet when connected so real funds land in / leave their Solana wallet.
 * Falls back to the org's preview user in Paper Sandbox mode and labels the preview transparently.
 */
export async function POST(req: Request) {
  let b: any; try { b = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }
  const direction = b?.direction === 'onramp' ? 'onramp' : 'offramp';
  const provider = b?.provider === 'paypal' ? 'paypal' : 'coinbase';
  const amtNum = Number(b?.amount ?? 0);
  if (!Number.isFinite(amtNum) || amtNum < 1 || amtNum > 50_000) {
    return Response.json({ ok: false, message: 'Enter a dollar amount between $1 and $50,000.' }, { status: 400 });
  }
  const amount = amtNum.toFixed(2);
  const paperId = accountIdFrom(req);
  const liveId = liveBorrowerIdFrom(req);

  try {
    let userId: string | undefined;
    let isOwnLiveWallet = false;

    if (liveId) {
      const [row] = await db().select({ u: schema.borrowers.tmUserId }).from(schema.borrowers).where(eq(schema.borrowers.id, liveId)).limit(1);
      if (row?.u) { userId = row.u; isOwnLiveWallet = true; }
    }
    if (!userId) {
      userId = process.env.TM_QUOTE_USER_ID ?? (await db().select({ u: schema.borrowers.tmUserId }).from(schema.borrowers).limit(1))[0]?.u;
    }
    if (!userId) throw new Error('No True Markets organization user configured for ramp session.');

    const ramp = await createRamp({ userId, direction, provider, amount });
    if (paperId && !isOwnLiveWallet) {
      await db().insert(schema.paperEvents).values({
        accountId: paperId,
        kind: 'offramp_preview',
        amountMicro: BigInt(Math.round(amtNum * 1_000_000)),
        detail: { direction, provider, liveGatewaySession: true, rampId: ramp.id ?? null },
      }).catch(() => {});
    }
    return Response.json({
      ok: true,
      liveGateway: true,
      ownWallet: isOwnLiveWallet,
      direction,
      provider,
      amount,
      redirectUrl: ramp.redirect_url,
      note: isOwnLiveWallet
        ? `Live ${provider} ${direction} session for your own non-custodial Solana wallet.`
        : 'Generated live by True Markets Gateway POST /v1/gateway/ramps. Connect your Live Wallet on /live to settle real funds to your own address.',
    });
  } catch (e: any) {
    const msg = String(e?.message ?? 'unavailable');
    const friendly = /not enough balance|insufficient/i.test(msg)
      ? `Off-ramp needs at least $${amount} real USDC in your Live Wallet. Fund your Solana wallet on /live first, or test a fiat On-Ramp.`
      : `Gateway ramp returned: ${msg}. Connect a funded Live Wallet on /live to complete real fiat settlement.`;
    return Response.json({
      ok: true,
      liveGateway: false,
      ownWallet: false,
      direction,
      provider,
      amount,
      redirectUrl: null,
      note: friendly,
    });
  }
}
