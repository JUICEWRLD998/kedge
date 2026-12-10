import {
  answerCallback,
  editTelegramMessage,
  handleTelegramCallback,
  handleTelegramCommand,
  sendTelegramMessage,
} from '@/lib/telegram/bot';

export const dynamic = 'force-dynamic';

/**
 * POST /api/telegram/webhook
 * Handles both slash commands (`message`) and interactive inline keyboard taps (`callback_query`).
 */
export async function POST(req: Request) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (expectedSecret) {
    const got = req.headers.get('x-telegram-bot-api-secret-token');
    if (got !== expectedSecret) return Response.json({ ok: false }, { status: 401 });
  }

  let update: any;
  try { update = await req.json(); } catch { return Response.json({ ok: true }); }

  // 1. Inline keyboard button taps -> edit message cleanly in place
  const cb = update?.callback_query;
  if (cb?.id && cb?.data && cb?.message?.chat?.id != null) {
    const chatId = String(cb.message.chat.id);
    const messageId = Number(cb.message.message_id);
    const username = typeof cb?.from?.username === 'string' ? cb.from.username : undefined;
    try {
      const [reply] = await Promise.all([
        handleTelegramCallback({ chatId, username, data: String(cb.data) }),
        answerCallback(String(cb.id)),
      ]);
      await editTelegramMessage(chatId, messageId, reply);
    } catch (e) {
      console.error('[telegram-callback]', e);
    }
    return Response.json({ ok: true });
  }

  // 2. Slash commands & text messages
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
