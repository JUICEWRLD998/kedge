import { handleTelegramCommand, sendTelegramMessage } from '@/lib/telegram/bot';

export const dynamic = 'force-dynamic';

/**
 * POST /api/telegram/webhook
 * Receives Telegram Bot API updates. Verifies X-Telegram-Bot-Api-Secret-Token if TELEGRAM_WEBHOOK_SECRET is configured.
 * Always returns 200 so Telegram does not retry endlessly on user errors.
 */
export async function POST(req: Request) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (expectedSecret) {
    const got = req.headers.get('x-telegram-bot-api-secret-token');
    if (got !== expectedSecret) return Response.json({ ok: false }, { status: 401 });
  }

  let update: any;
  try { update = await req.json(); } catch { return Response.json({ ok: true }); }

  const msg = update?.message;
  const chatId = msg?.chat?.id != null ? String(msg.chat.id) : null;
  const text = typeof msg?.text === 'string' ? msg.text : '';
  const username = typeof msg?.from?.username === 'string' ? msg.from.username : undefined;

  if (!chatId || !text.trim()) return Response.json({ ok: true });

  try {
    const reply = await handleTelegramCommand({ chatId, username, text });
    await sendTelegramMessage(chatId, reply);
  } catch (e) {
    console.error('[telegram-webhook]', e);
  }
  return Response.json({ ok: true });
}
