import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { accountIdFrom, setCookieHeader } from '@/lib/session/paper';
import { createAccount } from '@/lib/paper/service';
import { sendTelegramMessage, verifyTelegramConnectToken } from '@/lib/telegram/bot';

export const dynamic = 'force-dynamic';

const ip = (req: Request) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
const botUser = () => (process.env.TELEGRAM_BOT_USERNAME ?? '').replace(/^@/, '').trim();
const isConfigured = () => Boolean(process.env.TELEGRAM_BOT_TOKEN);

export async function GET(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  let [row] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.accountId, id)).limit(1);
  // Pre-generate linkCode on read so the Settings UI renders a native <a href={deepLink}> button that browsers never block as a popup!
  if (!row) {
    const code = randomBytes(6).toString('hex');
    await db().insert(schema.telegramLinks).values({ accountId: id, linkCode: code }).onConflictDoNothing();
    [row] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.accountId, id)).limit(1);
  }
  const username = botUser();
  return Response.json({
    ok: true,
    configured: isConfigured(),
    botUsername: username || null,
    linked: Boolean(row?.chatId),
    telegramUsername: row?.username ?? null,
    linkCode: row?.linkCode ?? null,
    deepLink: row?.linkCode && username ? `https://t.me/${username}?start=${row.linkCode}` : null,
  });
}

/**
 * POST { connectToken }: 1-tap connect coming from Telegram -> Web App (auto-creates a $5,000 balanced paper account if needed).
 * POST { test: true }: sends a live test alert to the linked chat.
 * POST {}: generates/returns a deep link for Web App -> Telegram.
 */
export async function POST(req: Request) {
  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }

  // 1-Tap connect initiated from inside Telegram (@kedgesentinel_bot)
  if (typeof body?.connectToken === 'string' && body.connectToken.trim()) {
    const parsed = verifyTelegramConnectToken(body.connectToken.trim());
    if (!parsed) {
      return Response.json({ ok: false, message: 'That Telegram link expired or is invalid. Tap Link Account in the bot again.' }, { status: 400 });
    }
    let accountId = accountIdFrom(req);
    let setCookie: string | null = null;

    if (!accountId) {
      // Check if this Telegram chat is already linked to an existing account; if so, restore it cleanly!
      const [prior] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.chatId, parsed.chatId)).limit(1);
      if (prior) {
        accountId = prior.accountId;
        setCookie = setCookieHeader(req, accountId);
      } else {
        const created = await createAccount({ startUsd: 5000, ip: ip(req), mode: 'balanced' });
        if (!created.ok) return Response.json({ ok: false, message: created.message }, { status: 422 });
        accountId = created.accountId;
        setCookie = setCookieHeader(req, accountId);
      }
    }

    const code = randomBytes(6).toString('hex');
    await db().insert(schema.telegramLinks).values({
      accountId,
      linkCode: code,
      chatId: parsed.chatId,
      username: parsed.username ?? null,
    }).onConflictDoUpdate({
      target: schema.telegramLinks.accountId,
      set: { chatId: parsed.chatId, username: parsed.username ?? null },
    });

    await sendTelegramMessage(parsed.chatId, {
      text: [
        '<b>● CONNECTED TO KEDGE SENTINEL</b>',
        '────────────────────────',
        'Your Kedge account is now paired with this Telegram chat. You can tap <b>My Loans &amp; LTV</b> anytime and receive 5-minute margin alerts automatically.',
      ].join('\n'),
      rows: [
        [{ text: 'View My Loans', callback_data: 'status' }, { text: 'Markets & Prices', callback_data: 'markets' }],
        [{ text: 'Open Kedge App ↗', url: process.env.KEDGE_URL ?? 'https://kedge-phi.vercel.app' }],
      ],
    }).catch(() => {});

    const username = botUser();
    const resBody = JSON.stringify({
      ok: true,
      configured: isConfigured(),
      botUsername: username || null,
      linked: true,
      telegramUsername: parsed.username ?? null,
      linkCode: code,
      deepLink: username ? `https://t.me/${username}?start=${code}` : null,
    });
    return new Response(resBody, {
      headers: { 'content-type': 'application/json', ...(setCookie ? { 'set-cookie': setCookie } : {}) },
    });
  }

  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });

  const [existing] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.accountId, id)).limit(1);

  if (body?.test) {
    if (!existing?.chatId) return Response.json({ ok: false, message: 'Link Telegram first before sending a test alert.' }, { status: 400 });
    const res = await sendTelegramMessage(existing.chatId, {
      text: [
        '<b>● KEDGE SENTINEL TEST ALERT</b>',
        '────────────────────────',
        'Your 5-minute risk alerts are active. You will be notified immediately if any open loan enters <b>Watch</b> or triggers a sale.',
      ].join('\n'),
      rows: [
        [{ text: 'Open Kedge App ↗', url: process.env.KEDGE_URL ?? 'https://kedge-phi.vercel.app' }],
        [{ text: 'View My Loans', callback_data: 'status' }, { text: 'Markets', callback_data: 'markets' }],
      ],
    });
    return res.ok ? Response.json({ ok: true }) : Response.json({ ok: false, message: res.error ?? 'Could not send Telegram alert.' }, { status: 502 });
  }

  const code = existing?.linkCode ?? randomBytes(6).toString('hex');
  if (!existing) {
    await db().insert(schema.telegramLinks).values({ accountId: id, linkCode: code });
  }
  const username = botUser();
  return Response.json({
    ok: true,
    configured: isConfigured(),
    botUsername: username || null,
    linked: Boolean(existing?.chatId),
    linkCode: code,
    deepLink: username ? `https://t.me/${username}?start=${code}` : null,
  });
}

export async function DELETE(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false }, { status: 401 });
  await db().delete(schema.telegramLinks).where(eq(schema.telegramLinks.accountId, id));
  return Response.json({ ok: true });
}
