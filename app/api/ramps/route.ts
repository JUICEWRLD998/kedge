import { db, schema } from '@/lib/db';
import { createRamp } from '@/lib/gateway/ramps';
import { accountIdFrom } from '@/lib/session/paper';

export const dynamic = 'force-dynamic';

/**
 * POST { direction: 'onramp' | 'offramp', provider: 'coinbase' | 'paypal', amount: "100.00" }
 * Calls True Markets Gateway POST /v1/gateway/ramps to generate a real fiat ramp redirect URL.
 * In Paper Sandbox mode, logs an honest preview event and clearly labels the returned Gateway redirect.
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

  try {
    const userId = process.env.TM_QUOTE_USER_ID ?? (await db().select({ u: schema.borrowers.tmUserId }).from(schema.borrowers).limit(1))[0]?.u;
    if (!userId) throw new Error('No True Markets organization user configured for ramp session.');
    const ramp = await createRamp({ userId, direction, provider, amount });
    if (paperId) {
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
      direction,
      provider,
      amount,
      redirectUrl: ramp.redirect_url,
      note: 'Generated live by True Markets Gateway POST /v1/gateway/ramps. Paper USDC is not real funds; use a funded Live Gateway wallet to complete settlement.',
    });
  } catch (e: any) {
    return Response.json({
      ok: true,
      liveGateway: false,
      direction,
      provider,
      amount,
      redirectUrl: null,
      note: `Gateway ramp endpoint unavailable in this environment (${String(e?.message ?? 'no key')}). With a live Gateway user, POST /v1/gateway/ramps returns an instant ${provider} ${direction} checkout link.`,
    });
  }
}
