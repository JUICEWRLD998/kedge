import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { accountIdFrom } from '@/lib/session/paper';
import { sendTelegramMessage } from '@/lib/telegram/bot';

export const dynamic = 'force-dynamic';

const botUser = () => (process.env.TELEGRAM_BOT_USERNAME ?? '').replace(/^@/, '').trim();
const isConfigured = () => Boolean(process.env.TELEGRAM_BOT_TOKEN);

export async function GET(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  const [row] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.accountId, id)).limit(1);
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

/** POST {} generates/returns a link code; POST { test: true } sends a live test alert to the linked chat. */
export async function POST(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }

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
